import { useId, useState } from "react";
import type {
  ComponentCategory,
  Currency,
  SalaryComponent,
} from "../../salary-components/schemas/salary-component.schemas";
import {
  SalaryTemplateApiError,
  salaryTemplateErrorMessage,
  type SalaryTemplateApi,
} from "../api/salary-template-api";
import type {
  SalaryCalculationResult,
  SalaryTemplate,
  SalaryTemplateDraftItem,
} from "../schemas/salary-template.schemas";

interface SalaryTemplateFormProps {
  api: SalaryTemplateApi;
  currencies: Currency[];
  catalogComponents: SalaryComponent[];
  editingTemplate: SalaryTemplate | null;
  onSaved: (template: SalaryTemplate, mode: "create" | "edit") => void;
  onCancel: () => void;
  onUnauthorized: () => void;
}

const categoryLabels: Record<ComponentCategory, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

export function SalaryTemplateForm({
  api,
  currencies,
  catalogComponents,
  editingTemplate,
  onSaved,
  onCancel,
  onUnauthorized,
}: SalaryTemplateFormProps) {
  const isEditing = editingTemplate !== null;
  const [name, setName] = useState(editingTemplate?.name ?? "");
  const [description, setDescription] = useState(editingTemplate?.description ?? "");
  const [currencyCode, setCurrencyCode] = useState(
    editingTemplate?.currencyCode ?? (currencies[0]?.code ?? "USD"),
  );
  const [isActive, setIsActive] = useState(editingTemplate?.isActive ?? true);
  const [items, setItems] = useState<SalaryTemplateDraftItem[]>(() =>
    editingTemplate
      ? editingTemplate.components.map((item) => ({
          componentId: item.componentId,
          value: item.value,
          sortOrder: item.sortOrder,
        }))
      : [],
  );
  const [selectedComponentId, setSelectedComponentId] = useState("");
  const [preview, setPreview] = useState<SalaryCalculationResult | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [pending, setPending] = useState(false);

  const headingId = useId();
  const previewHeadingId = useId();
  const nameId = useId();
  const currencyId = useId();
  const descriptionId = useId();
  const addComponentId = useId();
  const activeId = useId();

  const catalogById = new Map(catalogComponents.map((component) => [component.id, component]));
  const selectedIds = new Set(items.map((item) => item.componentId));
  const availableComponents = catalogComponents.filter(
    (component) => component.isActive && !selectedIds.has(component.id),
  );

  function handleAddComponent() {
    const targetId = selectedComponentId || (availableComponents[0]?.id ?? "");
    const component = catalogById.get(targetId);
    if (!component) {
      return;
    }
    setItems((current) => [
      ...current,
      {
        componentId: component.id,
        value: component.defaultValue,
        sortOrder: current.length + 1,
      },
    ]);
    setSelectedComponentId("");
    setPreview(null);
    setErrorMessage("");
  }

  function handleRemoveComponent(componentId: string) {
    setItems((current) => current.filter((item) => item.componentId !== componentId));
    setPreview(null);
    setErrorMessage("");
  }

  function handleValueChange(componentId: string, nextValue: string) {
    setItems((current) =>
      current.map((item) => (item.componentId === componentId ? { ...item, value: nextValue } : item)),
    );
    setPreview(null);
    setErrorMessage("");
  }

  async function handlePreview() {
    setErrorMessage("");
    if (items.length === 0) {
      setErrorMessage("Add at least BASIC component before previewing salary.");
      return;
    }
    setPreviewPending(true);
    try {
      const result = await api.preview({ currencyCode, components: items });
      setPreview(result);
    } catch (error) {
      if (error instanceof SalaryTemplateApiError && error.status === 401) {
        onUnauthorized();
        return;
      }
      setPreview(null);
      setErrorMessage(salaryTemplateErrorMessage(error));
    } finally {
      setPreviewPending(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    if (!name.trim()) {
      setErrorMessage("Enter a template name.");
      return;
    }
    if (items.length === 0) {
      setErrorMessage("Templates must include at least the BASIC component.");
      return;
    }

    setPending(true);
    try {
      const saved = isEditing
        ? await api.update(editingTemplate.id, {
            name,
            description,
            currencyCode,
            isActive,
            components: items,
          })
        : await api.create({
            name,
            description,
            currencyCode,
            isActive,
            components: items,
          });
      onSaved(saved, isEditing ? "edit" : "create");
    } catch (error) {
      if (error instanceof SalaryTemplateApiError && error.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(salaryTemplateErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel-card" aria-labelledby={headingId}>
      <div className="panel-header">
        <div>
          <h2 id={headingId}>{isEditing ? "Edit salary template" : "Add salary template"}</h2>
          <p className="panel-helper" style={{ marginTop: "4px", marginBottom: 0 }}>
            Combine active components (including BASIC), tune default values, and preview monthly totals.
          </p>
        </div>
        <button type="button" className="secondary-button" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>

      {errorMessage && <div role="alert" className="form-alert">{errorMessage}</div>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={nameId}>Template name</label>
            <input
              id={nameId}
              type="text"
              value={name}
              disabled={pending}
              placeholder="India Engineering"
              onChange={(event) => {
                setName(event.target.value);
                setErrorMessage("");
              }}
            />
          </div>

          <div className="field">
            <label htmlFor={currencyId}>Currency</label>
            <select
              id={currencyId}
              value={currencyCode}
              disabled={pending}
              onChange={(event) => {
                setCurrencyCode(event.target.value);
                setPreview(null);
                setErrorMessage("");
              }}
            >
              {currencies.map((currency) => (
                <option key={currency.code} value={currency.code}>
                  {currency.code} — {currency.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={descriptionId}>Description (optional)</label>
            <input
              id={descriptionId}
              type="text"
              value={description}
              disabled={pending}
              placeholder="Standard monthly package"
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>

        <div className="template-adder-row">
          <div className="field template-adder-select">
            <label htmlFor={addComponentId}>Add component</label>
            <select
              id={addComponentId}
              value={selectedComponentId}
              disabled={pending || availableComponents.length === 0}
              onChange={(event) => setSelectedComponentId(event.target.value)}
            >
              <option value="">
                {availableComponents.length === 0 ? "All active components added" : "Select a component"}
              </option>
              {availableComponents.map((component) => (
                <option key={component.id} value={component.id}>
                  {component.code} — {component.name} ({categoryLabels[component.category]})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="secondary-button"
            disabled={pending || availableComponents.length === 0}
            onClick={handleAddComponent}
          >
            Add to template
          </button>
        </div>

        {items.length > 0 && (
          <div className="template-items-list">
            {items.map((item) => {
              const catalog = catalogById.get(item.componentId);
              const existingMeta = editingTemplate?.components.find((c) => c.componentId === item.componentId);
              const code = catalog?.code ?? existingMeta?.componentCode ?? "COMPONENT";
              const title = catalog?.name ?? existingMeta?.componentName ?? code;
              const calcType = catalog?.calculationType ?? existingMeta?.calculationType ?? "FIXED";
              const basis = catalog?.percentageBasis ?? existingMeta?.percentageBasis ?? null;
              const category = catalog?.category ?? existingMeta?.category ?? "EARNING";
              return (
                <div key={item.componentId} className="template-item-row" data-testid="template-component-row">
                  <div className="template-item-meta">
                    <span className="mono-cell">{code}</span>
                    <strong>{title}</strong>
                    <span className="cell-subtext">
                      {categoryLabels[category]} ·{" "}
                      {calcType === "FIXED" ? `Fixed (${currencyCode})` : `% of ${basis ?? "BASIC"}`}
                    </span>
                  </div>
                  <div className="template-item-controls">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Value for ${code}`}
                      value={item.value}
                      disabled={pending}
                      onChange={(event) => handleValueChange(item.componentId, event.target.value)}
                    />
                    <button
                      type="button"
                      className="secondary-button compact-button"
                      aria-label={`Remove ${code}`}
                      disabled={pending}
                      onClick={() => handleRemoveComponent(item.componentId)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isEditing && (
          <div className="checkbox-row">
            <label htmlFor={activeId} className="checkbox-label">
              <input
                id={activeId}
                type="checkbox"
                checked={isActive}
                disabled={pending}
                onChange={(event) => setIsActive(event.target.checked)}
              />
              <span>Active template</span>
            </label>
          </div>
        )}

        <div className="form-actions">
          <button
            type="button"
            className="secondary-button"
            disabled={pending || previewPending}
            onClick={handlePreview}
          >
            {previewPending ? "Calculating…" : "Preview salary"}
          </button>
          <button type="submit" className="primary-button inline-button" disabled={pending}>
            {pending ? "Saving…" : isEditing ? "Save changes" : "Save template"}
          </button>
        </div>
      </form>

      {preview && (
        <section className="preview-panel" aria-labelledby={previewHeadingId}>
          <h3 id={previewHeadingId}>Salary preview</h3>
          <div className="preview-totals-grid">
            <div className="preview-metric">
              <span>Gross</span>
              <strong>{preview.currencyCode} {preview.totals.gross}</strong>
            </div>
            <div className="preview-metric">
              <span>Deductions</span>
              <strong>{preview.currencyCode} {preview.totals.deductions}</strong>
            </div>
            <div className="preview-metric">
              <span>Net</span>
              <strong>{preview.currencyCode} {preview.totals.net}</strong>
            </div>
            <div className="preview-metric">
              <span>Employer contrib.</span>
              <strong>{preview.currencyCode} {preview.totals.employerContributions}</strong>
            </div>
            <div className="preview-metric">
              <span>CTC</span>
              <strong>{preview.currencyCode} {preview.totals.ctc}</strong>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
