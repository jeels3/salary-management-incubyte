import { useId, useState } from "react";
import { employeeErrorMessage, type EmployeeApi } from "../api/employee-api";
import {
  createEmployeeFormSchema,
  type CreateEmployeeFormInput,
  type Employee,
  type EmploymentType,
} from "../schemas/employee.schemas";

interface CreateEmployeeFormProps {
  token: string;
  api: EmployeeApi;
  onCreated: (employee: Employee) => void;
  onCancel: () => void;
  onUnauthorized: () => void;
}

const initialValues: CreateEmployeeFormInput = {
  employeeCode: "",
  email: "",
  fullName: "",
  country: "",
  department: "",
  jobTitle: "",
  employmentType: "FULL_TIME",
  joiningDate: "",
};

export function CreateEmployeeForm({
  token,
  api,
  onCreated,
  onCancel,
  onUnauthorized,
}: CreateEmployeeFormProps) {
  const [values, setValues] = useState<CreateEmployeeFormInput>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof CreateEmployeeFormInput, string>>>({});
  const [submitError, setSubmitError] = useState("");
  const [pending, setPending] = useState(false);

  const codeId = useId();
  const emailId = useId();
  const nameId = useId();
  const countryId = useId();
  const departmentId = useId();
  const jobTitleId = useId();
  const typeId = useId();
  const joiningDateId = useId();

  function updateField<K extends keyof CreateEmployeeFormInput>(field: K, value: CreateEmployeeFormInput[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setSubmitError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");
    const parsed = createEmployeeFormSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<keyof CreateEmployeeFormInput, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CreateEmployeeFormInput | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setPending(true);
    try {
      const created = await api.create(token, parsed.data);
      setValues(initialValues);
      onCreated(created);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "status" in error &&
        (error as { status: number }).status === 401
      ) {
        onUnauthorized();
        return;
      }
      setSubmitError(employeeErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel-card" aria-labelledby="create-employee-heading">
      <div className="panel-header">
        <h2 id="create-employee-heading">Add employee</h2>
        <button type="button" className="secondary-button" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
      {submitError && <div role="alert" className="form-alert">{submitError}</div>}
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={codeId}>Employee ID</label>
            <input
              id={codeId}
              type="text"
              value={values.employeeCode}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.employeeCode)}
              placeholder="EMP-001"
              onChange={(event) => updateField("employeeCode", event.target.value)}
            />
            {fieldErrors.employeeCode && <p className="field-error">{fieldErrors.employeeCode}</p>}
          </div>

          <div className="field">
            <label htmlFor={emailId}>Email address</label>
            <input
              id={emailId}
              type="email"
              value={values.email}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.email)}
              placeholder="employee@acme.test"
              onChange={(event) => updateField("email", event.target.value)}
            />
            {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
          </div>

          <div className="field">
            <label htmlFor={nameId}>Full name</label>
            <input
              id={nameId}
              type="text"
              value={values.fullName}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.fullName)}
              placeholder="Anita Sharma"
              onChange={(event) => updateField("fullName", event.target.value)}
            />
            {fieldErrors.fullName && <p className="field-error">{fieldErrors.fullName}</p>}
          </div>

          <div className="field">
            <label htmlFor={countryId}>Country</label>
            <input
              id={countryId}
              type="text"
              value={values.country}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.country)}
              placeholder="India"
              onChange={(event) => updateField("country", event.target.value)}
            />
            {fieldErrors.country && <p className="field-error">{fieldErrors.country}</p>}
          </div>

          <div className="field">
            <label htmlFor={departmentId}>Department</label>
            <input
              id={departmentId}
              type="text"
              value={values.department}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.department)}
              placeholder="Engineering"
              onChange={(event) => updateField("department", event.target.value)}
            />
            {fieldErrors.department && <p className="field-error">{fieldErrors.department}</p>}
          </div>

          <div className="field">
            <label htmlFor={jobTitleId}>Job title</label>
            <input
              id={jobTitleId}
              type="text"
              value={values.jobTitle}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.jobTitle)}
              placeholder="Software Engineer"
              onChange={(event) => updateField("jobTitle", event.target.value)}
            />
            {fieldErrors.jobTitle && <p className="field-error">{fieldErrors.jobTitle}</p>}
          </div>

          <div className="field">
            <label htmlFor={typeId}>Employment type</label>
            <select
              id={typeId}
              value={values.employmentType}
              disabled={pending}
              onChange={(event) => updateField("employmentType", event.target.value as EmploymentType)}
            >
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="CONTRACT">Contract</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor={joiningDateId}>Joining date</label>
            <input
              id={joiningDateId}
              type="date"
              value={values.joiningDate}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.joiningDate)}
              onChange={(event) => updateField("joiningDate", event.target.value)}
            />
            {fieldErrors.joiningDate && <p className="field-error">{fieldErrors.joiningDate}</p>}
          </div>
        </div>
        <div className="form-actions">
          <button type="submit" className="primary-button inline-button" disabled={pending}>
            {pending ? "Creating…" : "Create employee"}
          </button>
        </div>
      </form>
    </section>
  );
}
