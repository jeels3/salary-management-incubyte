import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { EmployeeApiError, employeeErrorMessage, type EmployeeApi } from "../api/employee-api";
import { CreateEmployeeForm } from "../components/CreateEmployeeForm";
import type {
  Employee,
  EmployeeListFilters,
  EmployeeSortBy,
  EmployeeStatus,
  EmploymentType,
  PaginationMetadata,
  SortOrder,
} from "../schemas/employee.schemas";

const defaultFilters: EmployeeListFilters = {
  search: "",
  country: "",
  department: "",
  sortBy: "createdAt",
  sortOrder: "desc",
  page: 1,
  pageSize: 20,
};

const employmentTypeLabels: Record<EmploymentType, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
};

export function EmployeesPage({ api }: { api: EmployeeApi }) {
  const { session, expireSession } = useAuth();
  const [draftFilters, setDraftFilters] = useState<EmployeeListFilters>(defaultFilters);
  const [appliedFilters, setAppliedFilters] = useState<EmployeeListFilters>(defaultFilters);
  const [items, setItems] = useState<Employee[]>([]);
  const [pagination, setPagination] = useState<PaginationMetadata>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  const searchId = useId();
  const countryId = useId();
  const departmentId = useId();
  const typeId = useId();
  const statusId = useId();
  const sortId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    api.list(appliedFilters).then(
      (data) => {
        if (cancelled) {
          return;
        }
        setItems(data.items);
        setPagination(data.pagination);
        setLoadError("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof EmployeeApiError && error.status === 401) {
          expireSession();
          return;
        }
        setLoadError(employeeErrorMessage(error));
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
    setAppliedFilters({ ...draftFilters, page: 1 });
  }

  function handleResetFilters() {
    setLoading(true);
    setDraftFilters(defaultFilters);
    setAppliedFilters(defaultFilters);
  }

  const sortValue = `${draftFilters.sortBy}:${draftFilters.sortOrder}`;

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />PEOPLE DIRECTORY</span>
          <h1>Employees</h1>
          <p className="workspace-description">
            Search, filter, and manage employee profiles and employment periods.
          </p>
        </div>
        <button
          type="button"
          className="primary-button inline-button"
          onClick={() => {
            setStatusMessage("");
            setShowCreateForm(true);
          }}
        >
          Add employee
        </button>
      </div>

      {statusMessage && <div className="form-success" role="status">{statusMessage}</div>}
      {loadError && <div className="form-alert" role="alert">{loadError}</div>}

      {showCreateForm && (
        <CreateEmployeeForm
          api={api}
          onUnauthorized={expireSession}
          onCancel={() => setShowCreateForm(false)}
          onCreated={(created) => {
            setShowCreateForm(false);
            setStatusMessage(`Added ${created.fullName} (${created.employeeCode}).`);
            setLoading(true);
            setAppliedFilters((current) => ({ ...current, page: 1 }));
            setReloadCount((count) => count + 1);
          }}
        />
      )}

      <section className="panel-card filter-panel" aria-label="Employee filters">
        <form className="filter-grid" onSubmit={handleFilterSubmit}>
          <div className="field">
            <label htmlFor={searchId}>Search by name or ID</label>
            <input
              id={searchId}
              type="search"
              placeholder="Name or employee ID"
              value={draftFilters.search ?? ""}
              onChange={(event) => setDraftFilters((c) => ({ ...c, search: event.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor={countryId}>Country</label>
            <input
              id={countryId}
              type="text"
              placeholder="All countries"
              value={draftFilters.country ?? ""}
              onChange={(event) => setDraftFilters((c) => ({ ...c, country: event.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor={departmentId}>Department</label>
            <input
              id={departmentId}
              type="text"
              placeholder="All departments"
              value={draftFilters.department ?? ""}
              onChange={(event) => setDraftFilters((c) => ({ ...c, department: event.target.value }))}
            />
          </div>

          <div className="field">
            <label htmlFor={typeId}>Employment type</label>
            <Select
              id={typeId}
              value={draftFilters.employmentType ?? ""}
              onChange={(nextValue) =>
                setDraftFilters((c) => ({
                  ...c,
                  employmentType: nextValue ? (nextValue as EmploymentType) : undefined,
                }))
              }
              options={[
                { value: "", label: "All types" },
                { value: "FULL_TIME", label: "Full-time" },
                { value: "PART_TIME", label: "Part-time" },
                { value: "CONTRACT", label: "Contract" },
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={statusId}>Status</label>
            <Select
              id={statusId}
              value={draftFilters.status ?? ""}
              onChange={(nextValue) =>
                setDraftFilters((c) => ({
                  ...c,
                  status: nextValue ? (nextValue as EmployeeStatus) : undefined,
                }))
              }
              options={[
                { value: "", label: "All statuses" },
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={sortId}>Sort by</label>
            <Select
              id={sortId}
              value={sortValue}
              onChange={(nextValue) => {
                const [sortBy, sortOrder] = nextValue.split(":") as [EmployeeSortBy, SortOrder];
                setDraftFilters((c) => ({ ...c, sortBy, sortOrder }));
              }}
              options={[
                { value: "createdAt:desc", label: "Newest first" },
                { value: "fullName:asc", label: "Name (A–Z)" },
                { value: "fullName:desc", label: "Name (Z–A)" },
                { value: "employeeCode:asc", label: "Employee ID (A–Z)" },
                { value: "country:asc", label: "Country (A–Z)" },
                { value: "department:asc", label: "Department (A–Z)" },
              ]}
            />
          </div>

          <div className="filter-actions">
            <button type="submit" className="primary-button inline-button">Apply filters</button>
            <button type="button" className="secondary-button" onClick={handleResetFilters}>Reset</button>
          </div>
        </form>
      </section>

      <section className="panel-card" aria-label="Employee directory">
        <div className="directory-summary">
          <span>{loading ? "Loading employees…" : `${pagination.total} employee${pagination.total === 1 ? "" : "s"}`}</span>
        </div>

        {!loading && items.length === 0 ? (
          <p className="empty-state">No employees match the current filters.</p>
        ) : (
          <div className="table-scroll table-scroll-records">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Name</th>
                  <th>Department</th>
                  <th>Country</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Joining date</th>
                </tr>
              </thead>
              <tbody>
                {items.map((employee) => (
                  <tr key={employee.id}>
                    <td className="mono-cell">{employee.employeeCode}</td>
                    <td>
                      <Link className="table-link" to={`/employees/${employee.id}`}>
                        {employee.fullName}
                      </Link>
                      <div className="cell-subtext">{employee.jobTitle}</div>
                    </td>
                    <td>{employee.department}</td>
                    <td>{employee.country}</td>
                    <td className="nowrap-cell">{employmentTypeLabels[employee.employmentType]}</td>
                    <td className="nowrap-cell">
                      <span className={employee.status === "ACTIVE" ? "status-pill active" : "status-pill inactive"}>
                        {employee.status}
                      </span>
                    </td>
                    <td className="mono-cell">{employee.joiningDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="pagination-bar">
            <button
              type="button"
              className="secondary-button"
              disabled={pagination.page <= 1 || loading}
              onClick={() => {
                setLoading(true);
                setAppliedFilters((c) => ({ ...c, page: c.page - 1 }));
              }}
            >
              Previous
            </button>
            <span>Page {pagination.page} of {pagination.totalPages}</span>
            <button
              type="button"
              className="secondary-button"
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => {
                setLoading(true);
                setAppliedFilters((c) => ({ ...c, page: c.page + 1 }));
              }}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </WorkspaceLayout>
  );
}
