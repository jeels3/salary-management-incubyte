import { useEffect, useId, useState } from "react";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import {
  SalaryComponentApiError,
  salaryComponentErrorMessage,
  type SalaryComponentApi,
} from "../api/salary-component-api";
import { SalaryComponentForm } from "../components/SalaryComponentForm";
import type {
  CalculationType,
  ComponentCategory,
  Currency,
  SalaryComponent,
  SalaryComponentFilters,
} from "../schemas/salary-component.schemas";

const categoryLabels: Record<ComponentCategory, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

const categoryBadgeClasses: Record<ComponentCategory, string> = {
  EARNING: "category-badge earning",
  DEDUCTION: "category-badge deduction",
  EMPLOYER_CONTRIBUTION: "category-badge contribution",
};

const defaultFilters: SalaryComponentFilters = {
  search: "",
};

function formatCalculation(component: SalaryComponent): string {
  if (component.calculationType === "FIXED") {
    return `${component.defaultCurrencyCode ?? ""} ${component.defaultValue}`.trim();
  }
  return `${component.defaultValue}% of ${component.percentageBasis ?? "BASIC"}`;
}

export function SalaryComponentsPage({ api }: { api: SalaryComponentApi }) {
  const { session, expireSession } = useAuth();
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [components, setComponents] = useState<SalaryComponent[]>([]);
  const [draftFilters, setDraftFilters] = useState<SalaryComponentFilters>(defaultFilters);
  const [appliedFilters, setAppliedFilters] = useState<SalaryComponentFilters>(defaultFilters);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingComponent, setEditingComponent] = useState<SalaryComponent | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  const searchId = useId();
  const categoryId = useId();
  const calcTypeId = useId();
  const statusId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    Promise.all([api.listCurrencies(), api.list(appliedFilters)]).then(
      ([currencyList, componentList]) => {
        if (cancelled) {
          return;
        }
        setCurrencies(currencyList);
        setComponents(componentList);
        setLoadError("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof SalaryComponentApiError && error.status === 401) {
          expireSession();
          return;
        }
        setLoadError(salaryComponentErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, appliedFilters, expireSession, reloadCount, session]);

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

  const formKey = editingComponent ? `edit-${editingComponent.id}` : "create";

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />COMPENSATION MASTER</span>
          <h1>Salary components</h1>
          <p className="workspace-description">
            Configure earnings, deductions, employer contributions, calculation bases, and proration rules.
          </p>
        </div>
        <button
          type="button"
          className="primary-button inline-button"
          onClick={() => {
            setStatusMessage("");
            if (formOpen && editingComponent === null) {
              setFormOpen(false);
            } else {
              setEditingComponent(null);
              setFormOpen(true);
            }
          }}
        >
          {formOpen && editingComponent === null ? "Close form" : "Add component"}
        </button>
      </div>

      {statusMessage && <div className="form-success" role="status">{statusMessage}</div>}
      {loadError && <div className="form-alert" role="alert">{loadError}</div>}

      {formOpen && (
        <SalaryComponentForm
          key={formKey}
          api={api}
          currencies={currencies}
          editingComponent={editingComponent}
          onUnauthorized={expireSession}
          onCancel={() => {
            setFormOpen(false);
            setEditingComponent(null);
          }}
          onSaved={(saved, mode) => {
            setFormOpen(false);
            setEditingComponent(null);
            setStatusMessage(
              mode === "create"
                ? `Created component ${saved.code} (${saved.name}).`
                : `Updated component ${saved.code}.`,
            );
            setLoading(true);
            setReloadCount((count) => count + 1);
          }}
        />
      )}

      <section className="panel-card filter-panel" aria-label="Salary component filters">
        <form className="filter-grid" onSubmit={handleFilterSubmit}>
          <div className="field">
            <label htmlFor={searchId}>Search by code or name</label>
            <input
              id={searchId}
              type="search"
              placeholder="Code or name"
              value={draftFilters.search ?? ""}
              onChange={(event) => setDraftFilters((c) => ({ ...c, search: event.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor={categoryId}>Category</label>
            <select
              id={categoryId}
              value={draftFilters.category ?? ""}
              onChange={(event) =>
                setDraftFilters((c) => ({
                  ...c,
                  category: event.target.value ? (event.target.value as ComponentCategory) : undefined,
                }))
              }
            >
              <option value="">All categories</option>
              <option value="EARNING">Earning</option>
              <option value="DEDUCTION">Deduction</option>
              <option value="EMPLOYER_CONTRIBUTION">Employer contribution</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor={calcTypeId}>Calculation type</label>
            <select
              id={calcTypeId}
              value={draftFilters.calculationType ?? ""}
              onChange={(event) =>
                setDraftFilters((c) => ({
                  ...c,
                  calculationType: event.target.value ? (event.target.value as CalculationType) : undefined,
                }))
              }
            >
              <option value="">All types</option>
              <option value="FIXED">Fixed</option>
              <option value="PERCENTAGE">Percentage</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor={statusId}>Status</label>
            <select
              id={statusId}
              value={draftFilters.isActive === undefined ? "" : String(draftFilters.isActive)}
              onChange={(event) =>
                setDraftFilters((c) => ({
                  ...c,
                  isActive: event.target.value === "" ? undefined : event.target.value === "true",
                }))
              }
            >
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          <div className="filter-actions">
            <button type="submit" className="primary-button inline-button">Apply filters</button>
            <button type="button" className="secondary-button" onClick={handleResetFilters}>Reset</button>
          </div>
        </form>
      </section>

      <section className="panel-card" aria-label="Salary components directory">
        <div className="directory-summary">
          <span>
            {loading
              ? "Loading salary components…"
              : `${components.length} component${components.length === 1 ? "" : "s"}`}
          </span>
        </div>

        {!loading && components.length === 0 ? (
          <p className="empty-state">No salary components match the current filters.</p>
        ) : (
          <div className="table-scroll table-scroll-records">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Default rule</th>
                  <th>Proration</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {components.map((component) => (
                  <tr key={component.id}>
                    <td className="mono-cell">{component.code}</td>
                    <td>
                      <strong>{component.name}</strong>
                      {component.description && <div className="cell-subtext">{component.description}</div>}
                    </td>
                    <td className="nowrap-cell">
                      <span className={categoryBadgeClasses[component.category]}>
                        {categoryLabels[component.category]}
                      </span>
                    </td>
                    <td className="mono-cell">{formatCalculation(component)}</td>
                    <td className="nowrap-cell">{component.isProratable ? "Proratable" : "Full month"}</td>
                    <td className="nowrap-cell">
                      <span className={component.isActive ? "status-pill active" : "status-pill inactive"}>
                        {component.isActive ? "ACTIVE" : "INACTIVE"}
                      </span>
                    </td>
                    <td className="nowrap-cell">
                      <button
                        type="button"
                        className="secondary-button compact-button"
                        onClick={() => {
                          setStatusMessage("");
                          setEditingComponent(component);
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
