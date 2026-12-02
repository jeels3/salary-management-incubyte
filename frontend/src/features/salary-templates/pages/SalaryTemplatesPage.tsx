import { useEffect, useId, useState } from "react";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import type { SalaryComponentApi } from "../../salary-components/api/salary-component-api";
import type { Currency, SalaryComponent } from "../../salary-components/schemas/salary-component.schemas";
import {
  SalaryTemplateApiError,
  salaryTemplateErrorMessage,
  type SalaryTemplateApi,
} from "../api/salary-template-api";
import { SalaryTemplateForm } from "../components/SalaryTemplateForm";
import type { SalaryTemplate, SalaryTemplateFilters } from "../schemas/salary-template.schemas";

const defaultFilters: SalaryTemplateFilters = {
  search: "",
  currencyCode: "",
};

export function SalaryTemplatesPage({
  api,
  componentApi,
}: {
  api: SalaryTemplateApi;
  componentApi: SalaryComponentApi;
}) {
  const { session, expireSession } = useAuth();
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [catalogComponents, setCatalogComponents] = useState<SalaryComponent[]>([]);
  const [templates, setTemplates] = useState<SalaryTemplate[]>([]);
  const [draftFilters, setDraftFilters] = useState<SalaryTemplateFilters>(defaultFilters);
  const [appliedFilters, setAppliedFilters] = useState<SalaryTemplateFilters>(defaultFilters);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<SalaryTemplate | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  const searchId = useId();
  const currencyId = useId();
  const statusId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    Promise.all([
      componentApi.listCurrencies(),
      componentApi.list(),
      api.list(appliedFilters),
    ]).then(
      ([currencyList, componentList, templateList]) => {
        if (cancelled) {
          return;
        }
        setCurrencies(currencyList);
        setCatalogComponents(componentList);
        setTemplates(templateList);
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
          expireSession();
          return;
        }
        setLoadError(
          error instanceof SalaryTemplateApiError
            ? salaryTemplateErrorMessage(error)
            : "Something went wrong. Please try again.",
        );
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, appliedFilters, componentApi, expireSession, reloadCount, session]);

  function handleFilterSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setAppliedFilters({ ...draftFilters });
  }

  function handleResetFilters() {
    setLoading(true);
    setDraftFilters(defaultFilters);
    setAppliedFilters(defaultFilters);
  }

  const formKey = editingTemplate ? `edit-${editingTemplate.id}` : "create";

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />COMPENSATION BUNDLES</span>
          <h1>Salary templates</h1>
          <p className="workspace-description">
            Build reusable currency-scoped salary packages and preview monthly totals.
          </p>
        </div>
        <button
          type="button"
          className="primary-button inline-button"
          onClick={() => {
            setStatusMessage("");
            setEditingTemplate(null);
            setFormOpen(true);
          }}
        >
          Add template
        </button>
      </div>

      {statusMessage && <div className="form-success" role="status">{statusMessage}</div>}
      {loadError && <div className="form-alert" role="alert">{loadError}</div>}

      {formOpen && (
        <SalaryTemplateForm
          key={formKey}
          api={api}
          currencies={currencies}
          catalogComponents={catalogComponents}
          editingTemplate={editingTemplate}
          onUnauthorized={expireSession}
          onCancel={() => {
            setFormOpen(false);
            setEditingTemplate(null);
          }}
          onSaved={(saved, mode) => {
            setFormOpen(false);
            setEditingTemplate(null);
            setStatusMessage(
              mode === "create"
                ? `Created template ${saved.name} (${saved.currencyCode}).`
                : `Updated template ${saved.name}.`,
            );
            setLoading(true);
            setReloadCount((count) => count + 1);
          }}
        />
      )}

      <section className="panel-card filter-panel" aria-label="Salary template filters">
        <form className="filter-grid" onSubmit={handleFilterSubmit}>
          <div className="field">
            <label htmlFor={searchId}>Search by name</label>
            <input
              id={searchId}
              type="search"
              placeholder="Template name"
              value={draftFilters.search ?? ""}
              onChange={(event) => setDraftFilters((c) => ({ ...c, search: event.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor={currencyId}>Currency</label>
            <Select
              id={currencyId}
              value={draftFilters.currencyCode ?? ""}
              onChange={(nextValue) =>
                setDraftFilters((c) => ({
                  ...c,
                  currencyCode: nextValue || undefined,
                }))
              }
              options={[
                { value: "", label: "All currencies" },
                ...currencies.map((currency) => ({
                  value: currency.code,
                  label: currency.code,
                })),
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={statusId}>Status</label>
            <Select
              id={statusId}
              value={draftFilters.isActive === undefined ? "" : String(draftFilters.isActive)}
              onChange={(nextValue) =>
                setDraftFilters((c) => ({
                  ...c,
                  isActive: nextValue === "" ? undefined : nextValue === "true",
                }))
              }
              options={[
                { value: "", label: "All statuses" },
                { value: "true", label: "Active" },
                { value: "false", label: "Inactive" },
              ]}
            />
          </div>

          <div className="filter-actions">
            <button type="submit" className="primary-button inline-button">Apply filters</button>
            <button type="button" className="secondary-button" onClick={handleResetFilters}>Reset</button>
          </div>
        </form>
      </section>

      <section className="panel-card" aria-label="Salary templates directory">
        <div className="directory-summary">
          <span>
            {loading
              ? "Loading salary templates…"
              : `${templates.length} template${templates.length === 1 ? "" : "s"}`}
          </span>
        </div>

        {!loading && templates.length === 0 ? (
          <p className="empty-state">No salary templates match the current filters.</p>
        ) : (
          <div className="table-scroll table-scroll-records">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Currency</th>
                  <th>Components</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((template) => (
                  <tr key={template.id}>
                    <td>
                      <strong>{template.name}</strong>
                      {template.description && <div className="cell-subtext">{template.description}</div>}
                    </td>
                    <td className="mono-cell">{template.currencyCode}</td>
                    <td>
                      {template.components.length} component{template.components.length === 1 ? "" : "s"}
                      <div className="cell-subtext">
                        {template.components.map((c) => c.componentCode).join(", ")}
                      </div>
                    </td>
                    <td className="nowrap-cell">
                      <span className={template.isActive ? "status-pill active" : "status-pill inactive"}>
                        {template.isActive ? "ACTIVE" : "INACTIVE"}
                      </span>
                    </td>
                    <td className="nowrap-cell">
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => {
                          setStatusMessage("");
                          setEditingTemplate(template);
                          setFormOpen(true);
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </WorkspaceLayout>
  );
}
