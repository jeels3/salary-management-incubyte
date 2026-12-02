import { useEffect, useId, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import type { SalaryComponentApi } from "../../salary-components/api/salary-component-api";
import type { SalaryStructureApi } from "../../salary-structures/api/salary-structure-api";
import { EmployeeSalarySection } from "../../salary-structures/components/EmployeeSalarySection";
import type { SalaryTemplateApi } from "../../salary-templates/api/salary-template-api";
import { EmployeeApiError, employeeErrorMessage, type EmployeeApi } from "../api/employee-api";
import {
  isoDateInputSchema,
  updateEmployeeFormSchema,
  type Employee,
  type EmploymentType,
  type UpdateEmployeeFormInput,
} from "../schemas/employee.schemas";

function toFormValues(employee: Employee): UpdateEmployeeFormInput {
  return {
    employeeCode: employee.employeeCode,
    email: employee.email,
    fullName: employee.fullName,
    country: employee.country,
    department: employee.department,
    jobTitle: employee.jobTitle,
    employmentType: employee.employmentType,
  };
}

export function EmployeeDetailPage({
  api,
  salaryStructureApi,
  salaryTemplateApi,
  salaryComponentApi,
}: {
  api: EmployeeApi;
  salaryStructureApi: SalaryStructureApi;
  salaryTemplateApi: SalaryTemplateApi;
  salaryComponentApi: SalaryComponentApi;
}) {
  const { id } = useParams<{ id: string }>();
  const { session, expireSession } = useAuth();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [formValues, setFormValues] = useState<UpdateEmployeeFormInput | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof UpdateEmployeeFormInput, string>>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [lifecycleDate, setLifecycleDate] = useState("");
  const [lifecyclePending, setLifecyclePending] = useState(false);

  const codeId = useId();
  const emailId = useId();
  const nameId = useId();
  const countryId = useId();
  const departmentId = useId();
  const jobTitleId = useId();
  const typeId = useId();
  const lifecycleDateId = useId();

  const token = session?.token ?? "";

  useEffect(() => {
    if (!token || !id) {
      return;
    }
    let cancelled = false;
    api.getById(token, id).then(
      (data) => {
        if (cancelled) {
          return;
        }
        setEmployee(data);
        setFormValues(toFormValues(data));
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
  }, [api, expireSession, id, token]);

  function updateField<K extends keyof UpdateEmployeeFormInput>(field: K, value: UpdateEmployeeFormInput[K]) {
    setFormValues((current) => (current ? { ...current, [field]: value } : current));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setActionError("");
    setStatusMessage("");
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formValues || !id) {
      return;
    }
    setActionError("");
    setStatusMessage("");
    const parsed = updateEmployeeFormSchema.safeParse(formValues);
    if (!parsed.success) {
      const nextErrors: Partial<Record<keyof UpdateEmployeeFormInput, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof UpdateEmployeeFormInput | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const updated = await api.update(token, id, parsed.data);
      setEmployee(updated);
      setFormValues(toFormValues(updated));
      setStatusMessage("Employee details updated.");
    } catch (error) {
      if (error instanceof EmployeeApiError && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(employeeErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleLifecycleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee || !id) {
      return;
    }
    setActionError("");
    setStatusMessage("");

    const parsedDate = isoDateInputSchema.safeParse(lifecycleDate);
    if (!parsedDate.success) {
      setActionError(parsedDate.error.issues[0]?.message ?? "Enter a valid date.");
      return;
    }

    setLifecyclePending(true);
    try {
      const updated =
        employee.status === "ACTIVE"
          ? await api.deactivate(token, id, parsedDate.data)
          : await api.reactivate(token, id, parsedDate.data);
      setEmployee(updated);
      setFormValues(toFormValues(updated));
      setLifecycleDate("");
      setStatusMessage(
        updated.status === "INACTIVE"
          ? "Employee deactivated and employment period closed."
          : "Employee reactivated with a new employment period.",
      );
    } catch (error) {
      if (error instanceof EmployeeApiError && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(employeeErrorMessage(error));
    } finally {
      setLifecyclePending(false);
    }
  }

  return (
    <WorkspaceLayout>
      <div className="back-row">
        <Link to="/employees" className="back-link">← Back to employees</Link>
      </div>

      {loading && <p className="workspace-description">Loading employee…</p>}
      {loadError && <div role="alert" className="form-alert">{loadError}</div>}

      {!loading && employee && formValues && (
        <>
          <div className="page-header-row">
            <div>
              <span className="section-tag"><span className="tag-line" />{employee.employeeCode}</span>
              <h1>{employee.fullName}</h1>
              <p className="workspace-description">
                {employee.jobTitle} · {employee.department} · {employee.country}
              </p>
            </div>
            <span className={employee.status === "ACTIVE" ? "status-pill active" : "status-pill inactive"}>
              {employee.status}
            </span>
          </div>

          {statusMessage && <div role="status" className="form-success">{statusMessage}</div>}
          {actionError && <div role="alert" className="form-alert">{actionError}</div>}

          <div className="detail-grid">
            <section className="panel-card" aria-labelledby="edit-profile-heading">
              <h2 id="edit-profile-heading">Profile details</h2>
              <form onSubmit={handleSave} noValidate>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor={codeId}>Employee ID</label>
                    <input
                      id={codeId}
                      type="text"
                      value={formValues.employeeCode}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.employeeCode)}
                      onChange={(event) => updateField("employeeCode", event.target.value)}
                    />
                    {fieldErrors.employeeCode && <p className="field-error">{fieldErrors.employeeCode}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={emailId}>Email address</label>
                    <input
                      id={emailId}
                      type="email"
                      value={formValues.email}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.email)}
                      onChange={(event) => updateField("email", event.target.value)}
                    />
                    {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={nameId}>Full name</label>
                    <input
                      id={nameId}
                      type="text"
                      value={formValues.fullName}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      onChange={(event) => updateField("fullName", event.target.value)}
                    />
                    {fieldErrors.fullName && <p className="field-error">{fieldErrors.fullName}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={countryId}>Country</label>
                    <input
                      id={countryId}
                      type="text"
                      value={formValues.country}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.country)}
                      onChange={(event) => updateField("country", event.target.value)}
                    />
                    {fieldErrors.country && <p className="field-error">{fieldErrors.country}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={departmentId}>Department</label>
                    <input
                      id={departmentId}
                      type="text"
                      value={formValues.department}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.department)}
                      onChange={(event) => updateField("department", event.target.value)}
                    />
                    {fieldErrors.department && <p className="field-error">{fieldErrors.department}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={jobTitleId}>Job title</label>
                    <input
                      id={jobTitleId}
                      type="text"
                      value={formValues.jobTitle}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.jobTitle)}
                      onChange={(event) => updateField("jobTitle", event.target.value)}
                    />
                    {fieldErrors.jobTitle && <p className="field-error">{fieldErrors.jobTitle}</p>}
                  </div>

                  <div className="field">
                    <label htmlFor={typeId}>Employment type</label>
                    <select
                      id={typeId}
                      value={formValues.employmentType}
                      disabled={saving}
                      onChange={(event) => updateField("employmentType", event.target.value as EmploymentType)}
                    >
                      <option value="FULL_TIME">Full-time</option>
                      <option value="PART_TIME">Part-time</option>
                      <option value="CONTRACT">Contract</option>
                    </select>
                  </div>
                </div>
                <div className="form-actions">
                  <button type="submit" className="primary-button inline-button" disabled={saving}>
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </form>
            </section>

            <div className="detail-side">
              <section className="panel-card" aria-labelledby="lifecycle-heading">
                <h2 id="lifecycle-heading">
                  {employee.status === "ACTIVE" ? "End employment" : "Reactivate employee"}
                </h2>
                <p className="card-copy">
                  {employee.status === "ACTIVE"
                    ? "Deactivating preserves all history and invalidates any future salary revisions."
                    : "Reactivating preserves previous periods and starts a new employment period."}
                </p>
                <form onSubmit={handleLifecycleSubmit} noValidate>
                  <div className="field">
                    <label htmlFor={lifecycleDateId}>
                      {employee.status === "ACTIVE" ? "Last working date" : "New joining date"}
                    </label>
                    <input
                      id={lifecycleDateId}
                      type="date"
                      value={lifecycleDate}
                      disabled={lifecyclePending}
                      onChange={(event) => {
                        setLifecycleDate(event.target.value);
                        setActionError("");
                      }}
                    />
                  </div>
                  <button type="submit" className="secondary-button" disabled={lifecyclePending}>
                    {lifecyclePending
                      ? "Updating…"
                      : employee.status === "ACTIVE"
                        ? "Deactivate employee"
                        : "Reactivate employee"}
                  </button>
                </form>
              </section>

              <section className="panel-card" aria-labelledby="periods-heading">
                <h2 id="periods-heading">Employment periods</h2>
                <ul className="period-list">
                  {employee.employmentPeriods.map((period) => (
                    <li key={period.id} className="period-item" data-testid="employment-period-row">
                      <span>{period.startDate}</span>
                      <span className="period-arrow" aria-hidden="true">→</span>
                      <span>{period.endDate ?? "Present"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>

          <EmployeeSalarySection
            token={token}
            employee={employee}
            structureApi={salaryStructureApi}
            templateApi={salaryTemplateApi}
            componentApi={salaryComponentApi}
            onUnauthorized={expireSession}
          />
        </>
      )}
    </WorkspaceLayout>
  );
}
