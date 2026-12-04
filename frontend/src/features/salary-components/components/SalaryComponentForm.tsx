import { useId, useState } from "react";
import { Modal } from "../../../shared/components/Modal";
import { Select } from "../../../shared/components/Select";
import {
  salaryComponentErrorMessage,
  type SalaryComponentApi,
} from "../api/salary-component-api";
import { useSaveSalaryComponentMutation } from "../api/salary-component-queries";
import {
  salaryComponentFormSchema,
  type CalculationType,
  type ComponentCategory,
  type Currency,
  type PercentageBasis,
  type SalaryComponent,
  type SalaryComponentFormValues,
} from "../schemas/salary-component.schemas";

interface SalaryComponentFormProps {
  api: SalaryComponentApi;
  currencies: Currency[];
  editingComponent: SalaryComponent | null;
  onSaved: (component: SalaryComponent, mode: "create" | "edit") => void;
  onCancel: () => void;
}

function createInitialValues(
  editingComponent: SalaryComponent | null,
  currencies: Currency[],
): SalaryComponentFormValues {
  if (editingComponent) {
    return {
      code: editingComponent.code,
      name: editingComponent.name,
      description: editingComponent.description ?? "",
      category: editingComponent.category,
      calculationType: editingComponent.calculationType,
      percentageBasis: editingComponent.percentageBasis,
      defaultValue: editingComponent.defaultValue,
      defaultCurrencyCode: editingComponent.defaultCurrencyCode ?? (currencies[0]?.code ?? "USD"),
      isProratable: editingComponent.isProratable,
      isActive: editingComponent.isActive,
    };
  }
  return {
    code: "",
    name: "",
    description: "",
    category: "EARNING",
    calculationType: "FIXED",
    percentageBasis: "BASIC",
    defaultValue: "",
    defaultCurrencyCode: currencies[0]?.code ?? "USD",
    isProratable: true,
    isActive: true,
  };
}

export function SalaryComponentForm({
  api,
  currencies,
  editingComponent,
  onSaved,
  onCancel,
}: SalaryComponentFormProps) {
  const isEditing = editingComponent !== null;
  const [values, setValues] = useState<SalaryComponentFormValues>(() =>
    createInitialValues(editingComponent, currencies),
  );
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof SalaryComponentFormValues, string>>>({});
  const [validationError, setValidationError] = useState("");
  const saveMutation = useSaveSalaryComponentMutation(api);
  const pending = saveMutation.isPending;
  const submitError =
    validationError ||
    (saveMutation.isError ? salaryComponentErrorMessage(saveMutation.error) : "");

  const codeId = useId();
  const nameId = useId();
  const descriptionId = useId();
  const categoryId = useId();
  const calculationTypeId = useId();
  const basisId = useId();
  const currencyId = useId();
  const valueId = useId();
  const proratableId = useId();
  const activeId = useId();

  function updateField<K extends keyof SalaryComponentFormValues>(field: K, value: SalaryComponentFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setValidationError("");
    saveMutation.reset();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");
    saveMutation.reset();
    const parsed = salaryComponentFormSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<keyof SalaryComponentFormValues, string>> = {};
      let firstAlert = "";
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof SalaryComponentFormValues | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
        if (issue.code === "custom" && !firstAlert) {
          firstAlert = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      if (firstAlert) {
        setValidationError(firstAlert);
      }
      return;
    }

    try {
      const saved = await saveMutation.mutateAsync({
        id: editingComponent?.id,
        values: parsed.data,
      });
      onSaved(saved, isEditing ? "edit" : "create");
    } catch {
      return;
    }
  }

  return (
    <Modal
      title={isEditing ? "Edit salary component" : "Add salary component"}
      onClose={onCancel}
      closeDisabled={pending}
    >
      {submitError && <div role="alert" className="form-alert">{submitError}</div>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={codeId}>Component code</label>
            <input
              id={codeId}
              type="text"
              value={values.code}
              disabled={pending || editingComponent?.code === "BASIC"}
              aria-invalid={Boolean(fieldErrors.code)}
              placeholder="HRA"
              onChange={(event) => updateField("code", event.target.value)}
            />
            {fieldErrors.code && <p className="field-error">{fieldErrors.code}</p>}
          </div>

          <div className="field">
            <label htmlFor={nameId}>Name</label>
            <input
              id={nameId}
              type="text"
              value={values.name}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.name)}
              placeholder="House Rent Allowance"
              onChange={(event) => updateField("name", event.target.value)}
            />
            {fieldErrors.name && <p className="field-error">{fieldErrors.name}</p>}
          </div>

          <div className="field">
            <label htmlFor={categoryId}>Category</label>
            <Select
              id={categoryId}
              value={values.category}
              disabled={pending}
              onChange={(nextValue) => updateField("category", nextValue as ComponentCategory)}
              options={[
                { value: "EARNING", label: "Earning" },
                { value: "DEDUCTION", label: "Deduction" },
                { value: "EMPLOYER_CONTRIBUTION", label: "Employer contribution" },
              ]}
            />
          </div>

          <div className="field">
            <label htmlFor={calculationTypeId}>Calculation type</label>
            <Select
              id={calculationTypeId}
              value={values.calculationType}
              disabled={pending}
              onChange={(nextValue) => {
                const nextType = nextValue as CalculationType;
                setValues((current) => ({
                  ...current,
                  calculationType: nextType,
                  percentageBasis: nextType === "PERCENTAGE" ? (current.percentageBasis ?? "BASIC") : null,
                  defaultCurrencyCode:
                    nextType === "FIXED" ? (current.defaultCurrencyCode ?? currencies[0]?.code ?? "USD") : null,
                }));
                setFieldErrors((current) => ({
                  ...current,
                  percentageBasis: undefined,
                  defaultCurrencyCode: undefined,
                }));
                setValidationError("");
                saveMutation.reset();
              }}
              options={[
                { value: "FIXED", label: "Fixed amount" },
                { value: "PERCENTAGE", label: "Percentage" },
              ]}
            />
          </div>

          {values.calculationType === "FIXED" ? (
            <div className="field">
              <label htmlFor={currencyId}>Default currency</label>
              <Select
                id={currencyId}
                value={values.defaultCurrencyCode ?? ""}
                disabled={pending}
                aria-invalid={Boolean(fieldErrors.defaultCurrencyCode)}
                onChange={(nextValue) => updateField("defaultCurrencyCode", nextValue || null)}
                options={currencies.map((currency) => ({
                  value: currency.code,
                  label: `${currency.code} — ${currency.name}`,
                }))}
              />
              {fieldErrors.defaultCurrencyCode && <p className="field-error">{fieldErrors.defaultCurrencyCode}</p>}
            </div>
          ) : (
            <div className="field">
              <label htmlFor={basisId}>Percentage basis</label>
              <Select
                id={basisId}
                value={values.percentageBasis ?? "BASIC"}
                disabled={pending}
                aria-invalid={Boolean(fieldErrors.percentageBasis)}
                onChange={(nextValue) => updateField("percentageBasis", nextValue as PercentageBasis)}
                options={[
                  { value: "BASIC", label: "Basic" },
                  { value: "GROSS", label: "Gross" },
                ]}
              />
              {fieldErrors.percentageBasis && <p className="field-error">{fieldErrors.percentageBasis}</p>}
            </div>
          )}

          <div className="field">
            <label htmlFor={valueId}>Default value</label>
            <input
              id={valueId}
              type="text"
              inputMode="decimal"
              value={values.defaultValue}
              disabled={pending}
              aria-invalid={Boolean(fieldErrors.defaultValue)}
              placeholder={values.calculationType === "FIXED" ? "1000" : "20"}
              onChange={(event) => updateField("defaultValue", event.target.value)}
            />
            {fieldErrors.defaultValue && <p className="field-error">{fieldErrors.defaultValue}</p>}
          </div>

          <div className="field">
            <label htmlFor={descriptionId}>Description (optional)</label>
            <input
              id={descriptionId}
              type="text"
              value={values.description ?? ""}
              disabled={pending}
              placeholder="Monthly allowance or deduction rule"
              onChange={(event) => updateField("description", event.target.value)}
            />
          </div>
        </div>

        <div className="checkbox-row">
          <label htmlFor={proratableId} className="checkbox-label">
            <input
              id={proratableId}
              type="checkbox"
              checked={values.isProratable}
              disabled={pending}
              onChange={(event) => updateField("isProratable", event.target.checked)}
            />
            <span>Prorate for partial months</span>
          </label>

          {isEditing && (
            <label htmlFor={activeId} className="checkbox-label">
              <input
                id={activeId}
                type="checkbox"
                checked={values.isActive}
                disabled={pending || editingComponent?.code === "BASIC"}
                onChange={(event) => updateField("isActive", event.target.checked)}
              />
              <span>Active component</span>
            </label>
          )}
        </div>

        <div className="form-actions">
          <button type="submit" className="primary-button inline-button" disabled={pending}>
            {pending ? "Saving…" : isEditing ? "Save changes" : "Save component"}
          </button>
          <button type="button" className="secondary-button" onClick={onCancel} disabled={pending}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
