import { useEffect, useId, useState } from "react";
import { Modal } from "../../../shared/components/Modal";
import { Select } from "../../../shared/components/Select";
import type { Employee } from "../../employees/schemas/employee.schemas";
import type { SalaryComponentApi } from "../../salary-components/api/salary-component-api";
import type {
  ComponentCategory,
  Currency,
  SalaryComponent,
} from "../../salary-components/schemas/salary-component.schemas";
import {
  SalaryTemplateApiError,
  salaryTemplateErrorMessage,
  type SalaryTemplateApi,
} from "../../salary-templates/api/salary-template-api";
import type {
  SalaryCalculationResult,
  SalaryTemplate,
  SalaryTemplateDraftItem,
} from "../../salary-templates/schemas/salary-template.schemas";
import {
  SalaryStructureApiError,
  salaryStructureErrorMessage,
  type SalaryStructureApi,
} from "../api/salary-structure-api";
import type { SalaryStructure } from "../schemas/salary-structure.schemas";

interface EmployeeSalarySectionProps {
  employee: Employee;
  structureApi: SalaryStructureApi;
  templateApi: SalaryTemplateApi;
  componentApi: SalaryComponentApi;
  onUnauthorized: () => void;
}

const categoryLabels: Record<ComponentCategory, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

export function EmployeeSalarySection({
  employee,
  structureApi,
  templateApi,
  componentApi,
  onUnauthorized,
}: EmployeeSalarySectionProps) {
  const [structures, setStructures] = useState<SalaryStructure[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [templates, setTemplates] = useState<SalaryTemplate[]>([]);
  const [catalogComponents, setCatalogComponents] = useState<SalaryComponent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingStructure, setEditingStructure] = useState<SalaryStructure | null>(null);
  const [sourceTemplateId, setSourceTemplateId] = useState<string>("");
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [effectiveFrom, setEffectiveFrom] = useState(employee.joiningDate);
  const [items, setItems] = useState<SalaryTemplateDraftItem[]>([]);
  const [selectedComponentId, setSelectedComponentId] = useState("");
  const [preview, setPreview] = useState<SalaryCalculationResult | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const [asOfDate, setAsOfDate] = useState("");
  const [applicableResult, setApplicableResult] = useState<{
    checkedDate: string;
    structure: SalaryStructure | null;
  } | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [lookupPending, setLookupPending] = useState(false);

  const sectionHeadingId = useId();
  const previewHeadingId = useId();
  const applicableHeadingId = useId();
  const templateSelectId = useId();
  const currencySelectId = useId();
  const effectiveDateId = useId();
  const addComponentId = useId();
  const asOfInputId = useId();

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      structureApi.listByEmployee(employee.id, true),
      componentApi.listCurrencies(),
      templateApi.list({ isActive: true }),
      componentApi.list(),
    ]).then(
      ([structureList, currencyList, templateList, componentList]) => {
        if (cancelled) {
          return;
        }
        setStructures(structureList);
        setCurrencies(currencyList);
        setTemplates(templateList);
        setCatalogComponents(componentList);
        setLoadError("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (
          typeof error === "object" &&
          error !== null &&
          "status" in error &&
          (error as { status: number }).status === 401
        ) {
          onUnauthorized();
          return;
        }
        setLoadError(
          error instanceof SalaryStructureApiError
            ? salaryStructureErrorMessage(error)
            : "Could not load salary structures.",
        );
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [componentApi, employee.id, onUnauthorized, reloadCount, structureApi, templateApi]);

  const activePeriod = employee.employmentPeriods[employee.employmentPeriods.length - 1];
  const currentPeriodStructures = activePeriod
    ? structures.filter((s) => s.employmentPeriodId === activePeriod.id && s.status === "ACTIVE")
    : [];
  const isInitialForPeriod = currentPeriodStructures.length === 0;
  const periodCurrency = currentPeriodStructures[0]?.currencyCode ?? null;

  const isEditing = editingStructure !== null;
  const currencyLocked = isEditing
    ? currentPeriodStructures.some((s) => s.id !== editingStructure.id)
    : periodCurrency !== null;

  const catalogById = new Map(catalogComponents.map((c) => [c.id, c]));
  const selectedIds = new Set(items.map((item) => item.componentId));
  const availableComponents = catalogComponents.filter(
    (c) => c.isActive && !selectedIds.has(c.id),
  );

  function closeForm() {
    setFormOpen(false);
    setEditingStructure(null);
    setPreview(null);
    setFormError("");
  }

  function openForm() {
    setFormError("");
    setFormSuccess("");
    setPreview(null);
    setEditingStructure(null);
    if (isInitialForPeriod) {
      setSourceTemplateId("");
      setCurrencyCode(currencies[0]?.code ?? "USD");
      setEffectiveFrom(employee.joiningDate);
      setItems([]);
    } else {
      const latest = currentPeriodStructures[0];
      setSourceTemplateId("");
      setCurrencyCode(latest.currencyCode);
      setEffectiveFrom("");
      setItems(
        latest.components
          .filter((c) => c.componentId !== null && catalogById.has(c.componentId))
          .map((c, idx) => ({
            componentId: c.componentId!,
            value: c.value,
            sortOrder: idx + 1,
          })),
      );
    }
    setFormOpen(true);
  }

  function openEditForm(structure: SalaryStructure) {
    setFormError("");
    setFormSuccess("");
    setPreview(null);
    setEditingStructure(structure);
    setSourceTemplateId(structure.sourceTemplateId ?? "");
    setCurrencyCode(structure.currencyCode);
    setEffectiveFrom(structure.effectiveFrom);
    setItems(
      structure.components
        .filter((c) => c.componentId !== null && catalogById.has(c.componentId))
        .map((c, idx) => ({
          componentId: c.componentId!,
          value: c.value,
          sortOrder: idx + 1,
        })),
    );
    setFormOpen(true);
  }

  function handleTemplateChange(nextTemplateId: string) {
    setSourceTemplateId(nextTemplateId);
    setPreview(null);
    setFormError("");
    if (!nextTemplateId) {
      return;
    }
    const chosen = templates.find((t) => t.id === nextTemplateId);
    if (!chosen) {
      return;
    }
    if (!currencyLocked) {
      setCurrencyCode(chosen.currencyCode);
    }
    setItems(
      chosen.components.map((c, idx) => ({
        componentId: c.componentId,
        value: c.value,
        sortOrder: idx + 1,
      })),
    );
  }

  function handleAddComponent() {
    const targetId = selectedComponentId || (availableComponents[0]?.id ?? "");
    const component = catalogById.get(targetId);
    if (!component) {
      return;
    }
    setItems((current) => [
      ...current,
      { componentId: component.id, value: component.defaultValue, sortOrder: current.length + 1 },
    ]);
    setSelectedComponentId("");
    setPreview(null);
    setFormError("");
  }

  async function handlePreview() {
    setFormError("");
    if (items.length === 0) {
      setFormError("Add at least the BASIC component before previewing.");
      return;
    }
    setPreviewPending(true);
    try {
      const result = await templateApi.preview({ currencyCode, components: items });
      setPreview(result);
    } catch (error) {
      if (error instanceof SalaryTemplateApiError && error.status === 401) {
        onUnauthorized();
        return;
      }
      setPreview(null);
      setFormError(salaryTemplateErrorMessage(error));
    } finally {
      setPreviewPending(false);
    }
  }

  async function handleSaveStructure(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setFormSuccess("");
    if (!effectiveFrom.trim()) {
      setFormError("Enter an effective date.");
      return;
    }
    if (items.length === 0) {
      setFormError("Include at least the BASIC component.");
      return;
    }

    setSaving(true);
    try {
      if (isEditing) {
        await structureApi.update(editingStructure.id, {
          sourceTemplateId: sourceTemplateId || null,
          currencyCode,
          components: items,
        });
      } else {
        await structureApi.assign(employee.id, {
          sourceTemplateId: sourceTemplateId || null,
          currencyCode,
          effectiveFrom,
          components: items,
        });
      }
      setFormOpen(false);
      setEditingStructure(null);
      setPreview(null);
      setFormSuccess(
        isEditing
          ? "Salary structure updated."
          : isInitialForPeriod
            ? "Salary structure assigned."
            : "Salary revision saved.",
      );
      setLoading(true);
      setReloadCount((c) => c + 1);
    } catch (error) {
      if (error instanceof SalaryStructureApiError && error.status === 401) {
        onUnauthorized();
        return;
      }
      setFormError(salaryStructureErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleLookup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLookupError("");
    if (!asOfDate.trim()) {
      setLookupError("Choose a date to look up.");
      return;
    }
    setLookupPending(true);
    try {
      const found = await structureApi.getApplicable(employee.id, asOfDate.trim());
      setApplicableResult({ checkedDate: asOfDate.trim(), structure: found });
    } catch (error) {
      if (error instanceof SalaryStructureApiError && error.status === 401) {
        onUnauthorized();
        return;
      }
      setLookupError(salaryStructureErrorMessage(error));
    } finally {
      setLookupPending(false);
    }
  }

  return (
    <section className="panel-card salary-section" aria-labelledby={sectionHeadingId}>
      <div className="panel-header">
        <div>
          <h2 id={sectionHeadingId}>Salary and revisions</h2>
          <p className="panel-helper" style={{ marginTop: "4px", marginBottom: 0 }}>
            Assign a template or custom structure, schedule first-of-month revisions, and look up applicable pay for any date.
          </p>
          {employee.status === "INACTIVE" && (
            <p className="cell-subtext">Inactive employees cannot receive new salary revisions.</p>
          )}
        </div>
        <button
          type="button"
          className="primary-button inline-button"
          disabled={employee.status !== "ACTIVE" || loading}
          onClick={openForm}
        >
          {isInitialForPeriod ? "Assign salary" : "New revision"}
        </button>
      </div>

      {formSuccess && <div role="status" className="form-success">{formSuccess}</div>}
      {loadError && <div role="alert" className="form-alert">{loadError}</div>}

      {formOpen && (
        <Modal
          title={
            isEditing
              ? "Edit salary structure"
              : isInitialForPeriod
                ? "Assign salary"
                : "New salary revision"
          }
          subtitle="Select a source template or customize components, preview monthly totals, and save."
          onClose={closeForm}
          closeDisabled={saving}
          size="lg"
        >
          {formError && <div role="alert" className="form-alert">{formError}</div>}
          <form onSubmit={handleSaveStructure} noValidate>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={templateSelectId}>Source template</label>
                <Select
                  id={templateSelectId}
                  value={sourceTemplateId}
                  disabled={saving}
                  onChange={(nextValue) => handleTemplateChange(nextValue)}
                  options={[
                    { value: "", label: "Custom structure" },
                    ...templates.map((template) => ({
                      value: template.id,
                      label: `${template.name} (${template.currencyCode})`,
                    })),
                  ]}
                />
              </div>

              <div className="field">
                <label htmlFor={currencySelectId}>Salary currency</label>
                <Select
                  id={currencySelectId}
                  value={currencyCode}
                  disabled={saving || currencyLocked}
                  onChange={(nextValue) => {
                    setCurrencyCode(nextValue);
                    setPreview(null);
                  }}
                  options={currencies.map((currency) => ({
                    value: currency.code,
                    label: currency.code,
                  }))}
                />
              </div>

              <div className="field">
                <label htmlFor={effectiveDateId}>Effective date</label>
                <input
                  id={effectiveDateId}
                  type="date"
                  value={effectiveFrom}
                  disabled={saving || isEditing}
                  onChange={(event) => {
                    setEffectiveFrom(event.target.value);
                    setFormError("");
                  }}
                />
              </div>
            </div>

            <div className="template-adder-row">
              <div className="field template-adder-select">
                <label htmlFor={addComponentId}>Add component</label>
                <Select
                  id={addComponentId}
                  value={selectedComponentId}
                  disabled={saving || availableComponents.length === 0}
                  onChange={(nextValue) => setSelectedComponentId(nextValue)}
                  options={[
                    {
                      value: "",
                      label: availableComponents.length === 0 ? "All active components added" : "Select a component",
                    },
                    ...availableComponents.map((component) => ({
                      value: component.id,
                      label: `${component.code} — ${component.name} (${categoryLabels[component.category]})`,
                    })),
                  ]}
                />
              </div>
              <button
                type="button"
                className="secondary-button"
                disabled={saving || availableComponents.length === 0}
                onClick={handleAddComponent}
              >
                Add to salary
              </button>
            </div>

            {items.length > 0 && (
              <div className="template-items-list">
                {items.map((item) => {
                  const comp = catalogById.get(item.componentId);
                  const code = comp?.code ?? "COMPONENT";
                  const name = comp?.name ?? code;
                  return (
                    <div key={item.componentId} className="template-item-row">
                      <div className="template-item-meta">
                        <span className="mono-cell">{code}</span>
                        <strong>{name}</strong>
                        {comp && (
                          <span className="cell-subtext">
                            {categoryLabels[comp.category]} ·{" "}
                            {comp.calculationType === "FIXED"
                              ? `Fixed (${currencyCode})`
                              : `% of ${comp.percentageBasis ?? "BASIC"}`}
                          </span>
                        )}
                      </div>
                      <div className="template-item-controls">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Value for ${code}`}
                          value={item.value}
                          disabled={saving}
                          onChange={(event) => {
                            const nextVal = event.target.value;
                            setItems((current) =>
                              current.map((entry) =>
                                entry.componentId === item.componentId ? { ...entry, value: nextVal } : entry,
                              ),
                            );
                            setPreview(null);
                            setFormError("");
                          }}
                        />
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          aria-label={`Remove ${code}`}
                          disabled={saving}
                          onClick={() => {
                            setItems((current) => current.filter((entry) => entry.componentId !== item.componentId));
                            setPreview(null);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={saving || previewPending}
                onClick={handlePreview}
              >
                {previewPending ? "Calculating…" : "Preview salary"}
              </button>
              <button type="submit" className="primary-button inline-button" disabled={saving}>
                {saving ? "Saving…" : isEditing ? "Save changes" : "Save salary structure"}
              </button>
              <button type="button" className="secondary-button" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
            </div>
          </form>

          {preview && (
            <section className="preview-panel" aria-labelledby={previewHeadingId}>
              <h3 id={previewHeadingId}>Salary preview</h3>
              <div className="preview-totals-grid">
                <div className="preview-metric"><span>Gross</span><strong>{preview.currencyCode} {preview.totals.gross}</strong></div>
                <div className="preview-metric"><span>Deductions</span><strong>{preview.currencyCode} {preview.totals.deductions}</strong></div>
                <div className="preview-metric"><span>Net</span><strong>{preview.currencyCode} {preview.totals.net}</strong></div>
                <div className="preview-metric"><span>Employer contrib.</span><strong>{preview.currencyCode} {preview.totals.employerContributions}</strong></div>
                <div className="preview-metric"><span>CTC</span><strong>{preview.currencyCode} {preview.totals.ctc}</strong></div>
              </div>
            </section>
          )}
        </Modal>
      )}

      <form className="lookup-bar" onSubmit={handleLookup} noValidate>
        <div className="field">
          <label htmlFor={asOfInputId}>As-of date</label>
          <input
            id={asOfInputId}
            type="date"
            value={asOfDate}
            onChange={(event) => {
              setAsOfDate(event.target.value);
              setLookupError("");
            }}
          />
        </div>
        <button type="submit" className="secondary-button" disabled={lookupPending}>
          {lookupPending ? "Checking…" : "Lookup"}
        </button>
      </form>
      {lookupError && <div role="alert" className="form-alert">{lookupError}</div>}

      {applicableResult && (
        <section className="preview-panel" aria-labelledby={applicableHeadingId}>
          <h3 id={applicableHeadingId}>Applicable salary</h3>
          {applicableResult.structure === null ? (
            <p className="empty-state">No active salary structure on {applicableResult.checkedDate}.</p>
          ) : (
            <div className="preview-totals-grid">
              <div className="preview-metric">
                <span>Effective</span>
                <strong>{applicableResult.structure.effectiveFrom} → {applicableResult.structure.effectiveTo ?? "Present"}</strong>
              </div>
              <div className="preview-metric">
                <span>Gross</span>
                <strong>{applicableResult.structure.currencyCode} {applicableResult.structure.totals.gross}</strong>
              </div>
              <div className="preview-metric">
                <span>Net</span>
                <strong>{applicableResult.structure.currencyCode} {applicableResult.structure.totals.net}</strong>
              </div>
              <div className="preview-metric">
                <span>CTC</span>
                <strong>{applicableResult.structure.currencyCode} {applicableResult.structure.totals.ctc}</strong>
              </div>
            </div>
          )}
        </section>
      )}

      <div className="structure-history-list">
        {loading ? (
          <p className="empty-state">Loading salary history…</p>
        ) : structures.length === 0 ? (
          <p className="empty-state">No salary structures assigned yet.</p>
        ) : (
          structures.map((structure) => (
            <div key={structure.id} className="structure-card" data-testid="salary-structure-row">
              <div className="structure-card-header">
                <div>
                  <strong>
                    {structure.effectiveFrom} → {structure.effectiveTo ?? "Present"}
                  </strong>
                  <div className="cell-subtext">
                    {structure.currencyCode}
                    {structure.sourceTemplateName ? ` · Template: ${structure.sourceTemplateName}` : " · Custom"}
                  </div>
                </div>
                <div className="structure-card-actions">
                  <span className={structure.status === "ACTIVE" ? "status-pill active" : "status-pill inactive"}>
                    {structure.status}
                  </span>
                  {employee.status === "ACTIVE" &&
                    structure.status === "ACTIVE" &&
                    activePeriod?.id === structure.employmentPeriodId && (
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        disabled={saving}
                        onClick={() => openEditForm(structure)}
                      >
                        Edit
                      </button>
                    )}
                </div>
              </div>
              <div className="kpi-grid" style={{ marginBottom: "10px" }}>
                <div className="kpi-card">
                  <div className="kpi-label">Gross</div>
                  <div className="kpi-value">{structure.currencyCode} {structure.totals.gross}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Deductions</div>
                  <div className="kpi-value">{structure.currencyCode} {structure.totals.deductions}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Net</div>
                  <div className="kpi-value">{structure.currencyCode} {structure.totals.net}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">CTC</div>
                  <div className="kpi-value">{structure.currencyCode} {structure.totals.ctc}</div>
                </div>
              </div>
              <div className="cell-subtext">
                {structure.components
                  .map((c) => `${c.componentCode}: ${c.value}${c.calculationType === "PERCENTAGE" ? "%" : ""}`)
                  .join(" · ")}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
