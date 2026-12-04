import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Modal } from "../../../shared/components/Modal";
import { Select } from "../../../shared/components/Select";
import type { Employee } from "../../employees/schemas/employee.schemas";
import {
  PayrollApiError,
  payrollErrorMessage,
  type PayrollApi,
} from "../../payroll/api/payroll-api";
import {
  employeeNextSalaryQueryOptions,
  payrollListQueryOptions,
  unpaidLeaveEntriesQueryOptions,
  useDeleteUnpaidLeaveMutation,
  useDownloadSalarySlipPdfMutation,
  useFetchPayrollDetailMutation,
  useLookupSalarySlipMutation,
  useRecordUnpaidLeaveMutation,
} from "../../payroll/api/payroll-queries";
import {
  formatMoneyDisplay,
  recordUnpaidLeaveDatesFormSchema,
  salarySlipLookupFormSchema,
  type EmployeeNextSalary,
  type PayrollRecord,
  type PayrollRecordSummary,
  type SalarySlip,
} from "../../payroll/schemas/payroll.schemas";
import { SalarySlipView } from "../../payroll/components/SalarySlipView";
import type { SalaryComponentApi } from "../../salary-components/api/salary-component-api";
import {
  activeCurrenciesQueryOptions,
  salaryComponentListQueryOptions,
} from "../../salary-components/api/salary-component-queries";
import type { ComponentCategory } from "../../salary-components/schemas/salary-component.schemas";
import {
  salaryTemplateErrorMessage,
  type SalaryTemplateApi,
} from "../../salary-templates/api/salary-template-api";
import {
  salaryTemplateListQueryOptions,
  usePreviewSalaryTemplateMutation,
} from "../../salary-templates/api/salary-template-queries";
import type {
  SalaryCalculationResult,
  SalaryTemplateDraftItem,
} from "../../salary-templates/schemas/salary-template.schemas";
import {
  SalaryStructureApiError,
  salaryStructureErrorMessage,
  type SalaryStructureApi,
} from "../api/salary-structure-api";
import {
  employeeSalaryStructuresQueryOptions,
  useApplicableSalaryStructureMutation,
  useSaveSalaryStructureMutation,
} from "../api/salary-structure-queries";
import type { SalaryStructure } from "../schemas/salary-structure.schemas";

interface EmployeeSalarySectionProps {
  employee: Employee;
  structureApi: SalaryStructureApi;
  templateApi: SalaryTemplateApi;
  componentApi: SalaryComponentApi;
  payrollApi: PayrollApi;
}

type HistoryTab = "revisions" | "payrolls" | "unpaidLeaves" | "salarySlip";

interface BreakdownRow {
  key: string;
  code: string;
  name: string;
  category: ComponentCategory;
  calculationType: "FIXED" | "PERCENTAGE";
  percentageBasis: "BASIC" | "GROSS" | null;
  isProratable: boolean;
  configuredValue: string;
  baseAmount: string;
  calculatedAmount: string;
  calculatedAmountUsd: string | null;
}

interface BreakdownModalData {
  title: string;
  subtitle: string;
  currencyCode: string;
  totals: {
    gross: string;
    deductions: string;
    net: string;
    employerContributions: string;
    ctc: string;
  };
  usdTotals: {
    gross: string | null;
    net: string | null;
    ctc: string | null;
  } | null;
  appliedFxRate: string | null;
  payrollRecordId: string | null;
  editableStructure: SalaryStructure | null;
  components: BreakdownRow[];
}

const categoryLabels: Record<ComponentCategory, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contrib.",
};

const categoryBadgeClasses: Record<ComponentCategory, string> = {
  EARNING: "category-badge earning",
  DEDUCTION: "category-badge deduction",
  EMPLOYER_CONTRIBUTION: "category-badge contribution",
};

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatPeriodLabel(year: number, month: number): string {
  const monthStr = String(month).padStart(2, "0");
  const monthName = monthNames[month - 1] ?? monthStr;
  return `${year}-${monthStr} (${monthName})`;
}

function buildStructureBreakdown(
  structure: SalaryStructure,
  editable: boolean,
): BreakdownModalData {
  return {
    title: `Salary structure · ${structure.effectiveFrom} → ${structure.effectiveTo ?? "Present"}`,
    subtitle: `${structure.currencyCode} · ${
      structure.sourceTemplateName ? `Template: ${structure.sourceTemplateName}` : "Custom structure"
    } · Status: ${structure.status}`,
    currencyCode: structure.currencyCode,
    totals: structure.totals,
    usdTotals: null,
    appliedFxRate: null,
    payrollRecordId: null,
    editableStructure: editable ? structure : null,
    components: structure.components.map((component) => ({
      key: component.id,
      code: component.componentCode,
      name: component.componentName,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      configuredValue:
        component.calculationType === "PERCENTAGE"
          ? `${component.value}%`
          : formatMoneyDisplay(component.value),
      baseAmount: component.baseAmount,
      calculatedAmount: component.calculatedAmount,
      calculatedAmountUsd: null,
    })),
  };
}

function buildPayrollBreakdown(record: PayrollRecord): BreakdownModalData {
  return {
    title: `Payroll · ${formatPeriodLabel(record.periodYear, record.periodMonth)}`,
    subtitle:
      record.unpaidLeaveDays !== "0"
        ? `Payday ${record.paydayDate} · ${record.status === "FINALIZED" ? "Finalized" : "Draft"} · Paid ${record.paidDays} / ${record.calendarDaysInMonth} days (${record.unpaidLeaveDays} unpaid of ${record.eligibleDays} eligible)`
        : `Payday ${record.paydayDate} · ${record.status === "FINALIZED" ? "Finalized" : "Draft"} · Eligible ${record.eligibleDays} / ${record.calendarDaysInMonth} days`,
    currencyCode: record.currencyCode,
    totals: {
      gross: record.grossAmount,
      deductions: record.deductionsAmount,
      net: record.netAmount,
      employerContributions: record.employerContributionsAmount,
      ctc: record.ctcAmount,
    },
    usdTotals: {
      gross: record.grossUsd,
      net: record.netUsd,
      ctc: record.ctcUsd,
    },
    appliedFxRate: record.appliedFxRate,
    payrollRecordId: record.id,
    editableStructure: null,
    components: record.components.map((component) => ({
      key: component.id,
      code: component.componentCode,
      name: component.componentName,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      configuredValue:
        component.calculationType === "PERCENTAGE"
          ? `${component.configuredValue}%`
          : formatMoneyDisplay(component.configuredValue),
      baseAmount: component.baseAmount,
      calculatedAmount: component.calculatedAmount,
      calculatedAmountUsd: component.calculatedAmountUsd,
    })),
  };
}

function buildNextSalaryBreakdown(nextSalary: EmployeeNextSalary): BreakdownModalData | null {
  if (
    nextSalary.availability === "UNAVAILABLE" ||
    !nextSalary.periodYear ||
    !nextSalary.periodMonth ||
    !nextSalary.currencyCode ||
    !nextSalary.grossAmount ||
    !nextSalary.deductionsAmount ||
    !nextSalary.netAmount ||
    !nextSalary.employerContributionsAmount ||
    !nextSalary.ctcAmount
  ) {
    return null;
  }

  const whenLabel =
    nextSalary.availability === "SCHEDULED" && nextSalary.paydayDate
      ? `Payday ${nextSalary.paydayDate} (${nextSalary.payrollStatus === "FINALIZED" ? "Finalized" : "Draft"})`
      : `Payday window ${nextSalary.paydayWindowStart} to ${nextSalary.paydayWindowEnd} (Projected)`;

  return {
    title: `Next salary · ${formatPeriodLabel(nextSalary.periodYear, nextSalary.periodMonth)}`,
    subtitle:
      nextSalary.unpaidLeaveDays && nextSalary.unpaidLeaveDays !== "0"
        ? `${whenLabel} · Paid ${nextSalary.paidDays} / ${nextSalary.calendarDaysInMonth} days (${nextSalary.unpaidLeaveDays} unpaid)`
        : `${whenLabel} · Eligible ${nextSalary.eligibleDays} / ${nextSalary.calendarDaysInMonth} days`,
    currencyCode: nextSalary.currencyCode,
    totals: {
      gross: nextSalary.grossAmount,
      deductions: nextSalary.deductionsAmount,
      net: nextSalary.netAmount,
      employerContributions: nextSalary.employerContributionsAmount,
      ctc: nextSalary.ctcAmount,
    },
    usdTotals: {
      gross: nextSalary.grossUsd,
      net: nextSalary.netUsd,
      ctc: nextSalary.ctcUsd,
    },
    appliedFxRate: nextSalary.appliedFxRate,
    payrollRecordId: nextSalary.payrollRecordId,
    editableStructure: null,
    components: nextSalary.components.map((component, idx) => ({
      key: `${component.componentCode}-${idx}`,
      code: component.componentCode,
      name: component.componentName,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      configuredValue:
        component.calculationType === "PERCENTAGE"
          ? `${component.configuredValue}%`
          : formatMoneyDisplay(component.configuredValue),
      baseAmount: component.baseAmount,
      calculatedAmount: component.calculatedAmount,
      calculatedAmountUsd: component.calculatedAmountUsd,
    })),
  };
}

function unavailableNextSalaryMessage(nextSalary: EmployeeNextSalary): string {
  switch (nextSalary.reason) {
    case "INACTIVE_EMPLOYEE":
      return "No upcoming salary scheduled — employee is inactive.";
    case "NO_ACTIVE_SALARY_STRUCTURE":
      return "No upcoming salary estimate yet — assign an active salary structure.";
    case "DEDUCTIONS_EXCEED_GROSS":
      return "Next salary cannot be projected because deductions exceed gross.";
    case "INVALID_UNPAID_LEAVE_DAYS":
      return "Next salary cannot be projected because recorded unpaid leave exceeds eligible days.";
    default:
      return "No upcoming eligible payroll period found.";
  }
}

export function EmployeeSalarySection({
  employee,
  structureApi,
  templateApi,
  componentApi,
  payrollApi,
}: EmployeeSalarySectionProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>("revisions");

  const [formOpen, setFormOpen] = useState(false);
  const [editingStructure, setEditingStructure] = useState<SalaryStructure | null>(null);
  const [sourceTemplateId, setSourceTemplateId] = useState<string>("");
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [effectiveFrom, setEffectiveFrom] = useState(employee.joiningDate);
  const [items, setItems] = useState<SalaryTemplateDraftItem[]>([]);
  const [selectedComponentId, setSelectedComponentId] = useState("");
  const [preview, setPreview] = useState<SalaryCalculationResult | null>(null);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const [asOfDate, setAsOfDate] = useState("");
  const [applicableResult, setApplicableResult] = useState<{
    checkedDate: string;
    structure: SalaryStructure | null;
  } | null>(null);
  const [lookupError, setLookupError] = useState("");

  const [detailModal, setDetailModal] = useState<BreakdownModalData | null>(null);
  const [detailError, setDetailError] = useState("");

  const currentIso = new Date().toISOString().slice(0, 10);
  const [leaveStartDate, setLeaveStartDate] = useState(
    employee.joiningDate > currentIso ? employee.joiningDate : currentIso,
  );
  const [leaveEndDate, setLeaveEndDate] = useState("");
  const [leavePortion, setLeavePortion] = useState<"1" | "0.5">("1");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveError, setLeaveError] = useState("");
  const [leaveSuccess, setLeaveSuccess] = useState("");

  const nowDate = new Date();
  const defaultSlipYear = nowDate.getMonth() === 0 ? nowDate.getFullYear() - 1 : nowDate.getFullYear();
  const defaultSlipMonth = nowDate.getMonth() === 0 ? 12 : nowDate.getMonth();
  const [slipYearInput, setSlipYearInput] = useState(String(defaultSlipYear));
  const [slipMonthInput, setSlipMonthInput] = useState(String(defaultSlipMonth));
  const [salarySlip, setSalarySlip] = useState<SalarySlip | null>(null);
  const [slipError, setSlipError] = useState("");

  const sectionHeadingId = useId();
  const previewHeadingId = useId();
  const applicableHeadingId = useId();
  const templateSelectId = useId();
  const currencySelectId = useId();
  const effectiveDateId = useId();
  const addComponentId = useId();
  const asOfInputId = useId();
  const empLeaveStartId = useId();
  const empLeaveEndId = useId();
  const empLeavePortionId = useId();
  const empLeaveReasonId = useId();
  const slipYearId = useId();
  const slipMonthId = useId();

  const structuresQuery = useQuery(
    employeeSalaryStructuresQueryOptions(structureApi, employee.id, true, true),
  );
  const currenciesQuery = useQuery(activeCurrenciesQueryOptions(componentApi, true));
  const templatesQuery = useQuery(
    salaryTemplateListQueryOptions(templateApi, { isActive: true }, true),
  );
  const catalogComponentsQuery = useQuery(
    salaryComponentListQueryOptions(componentApi, {}, true),
  );
  const payrollRecordsQuery = useQuery(
    payrollListQueryOptions(payrollApi, { employeeId: employee.id, page: 1, pageSize: 50 }, true),
  );
  const nextSalaryQuery = useQuery(
    employeeNextSalaryQueryOptions(payrollApi, employee.id, true),
  );
  const unpaidLeavesQuery = useQuery(
    unpaidLeaveEntriesQueryOptions(
      payrollApi,
      { employeeId: employee.id, page: 1, pageSize: 100 },
      true,
    ),
  );

  const previewMutation = usePreviewSalaryTemplateMutation(templateApi);
  const saveStructureMutation = useSaveSalaryStructureMutation(structureApi, employee.id);
  const lookupMutation = useApplicableSalaryStructureMutation(structureApi, employee.id);
  const fetchPayrollDetailMutation = useFetchPayrollDetailMutation(payrollApi);
  const lookupSlipMutation = useLookupSalarySlipMutation(payrollApi);
  const downloadSlipPdfMutation = useDownloadSalarySlipPdfMutation(payrollApi);
  const recordLeaveMutation = useRecordUnpaidLeaveMutation(payrollApi);
  const deleteLeaveMutation = useDeleteUnpaidLeaveMutation(payrollApi);

  const structures = structuresQuery.data ?? [];
  const currencies = currenciesQuery.data ?? [];
  const templates = templatesQuery.data ?? [];
  const catalogComponents = catalogComponentsQuery.data ?? [];
  const payrollRecords = payrollRecordsQuery.data?.items ?? [];
  const nextSalary = nextSalaryQuery.data ?? null;
  const unpaidLeaves = unpaidLeavesQuery.data?.items ?? [];

  const loading =
    structuresQuery.isPending ||
    currenciesQuery.isPending ||
    templatesQuery.isPending ||
    catalogComponentsQuery.isPending ||
    payrollRecordsQuery.isPending ||
    nextSalaryQuery.isPending ||
    unpaidLeavesQuery.isPending;

  const firstQueryError =
    structuresQuery.error ??
    currenciesQuery.error ??
    templatesQuery.error ??
    catalogComponentsQuery.error ??
    payrollRecordsQuery.error ??
    nextSalaryQuery.error ??
    unpaidLeavesQuery.error;

  const loadError = firstQueryError
    ? firstQueryError instanceof SalaryStructureApiError
      ? salaryStructureErrorMessage(firstQueryError)
      : firstQueryError instanceof PayrollApiError
        ? payrollErrorMessage(firstQueryError)
        : "Could not load salary information."
    : "";

  const previewPending = previewMutation.isPending;
  const saving = saveStructureMutation.isPending;
  const lookupPending = lookupMutation.isPending;
  const detailLoading = fetchPayrollDetailMutation.isPending;
  const slipLoading = lookupSlipMutation.isPending;
  const slipDownloading = downloadSlipPdfMutation.isPending;
  const leaveSaving = recordLeaveMutation.isPending || deleteLeaveMutation.isPending;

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

  function isStructureEditable(structure: SalaryStructure): boolean {
    return (
      employee.status === "ACTIVE" &&
      structure.status === "ACTIVE" &&
      activePeriod?.id === structure.employmentPeriodId
    );
  }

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
    setDetailModal(null);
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
    try {
      const result = await previewMutation.mutateAsync({ currencyCode, components: items });
      setPreview(result);
    } catch (error) {
      setPreview(null);
      setFormError(salaryTemplateErrorMessage(error));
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

    try {
      if (isEditing) {
        await saveStructureMutation.mutateAsync({
          mode: "update",
          structureId: editingStructure.id,
          sourceTemplateId: sourceTemplateId || null,
          currencyCode,
          components: items,
        });
      } else {
        await saveStructureMutation.mutateAsync({
          mode: "assign",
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
    } catch (error) {
      setFormError(salaryStructureErrorMessage(error));
    }
  }

  async function handleLookup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLookupError("");
    if (!asOfDate.trim()) {
      setLookupError("Choose a date to look up.");
      return;
    }
    try {
      const found = await lookupMutation.mutateAsync(asOfDate.trim());
      setApplicableResult({ checkedDate: asOfDate.trim(), structure: found });
    } catch (error) {
      setLookupError(salaryStructureErrorMessage(error));
    }
  }

  async function handleOpenPayrollDetail(summary: PayrollRecordSummary) {
    setDetailError("");
    try {
      const record = await fetchPayrollDetailMutation.mutateAsync(summary.id);
      setDetailModal(buildPayrollBreakdown(record));
    } catch (error) {
      setDetailError(payrollErrorMessage(error));
    }
  }

  async function handleGenerateSalarySlip(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSlipError("");
    const parsed = salarySlipLookupFormSchema.safeParse({
      periodYear: Number(slipYearInput),
      periodMonth: Number(slipMonthInput),
    });
    if (!parsed.success) {
      setSlipError(parsed.error.issues[0]?.message ?? "Enter a valid year and month.");
      setSalarySlip(null);
      return;
    }

    try {
      const loaded = await lookupSlipMutation.mutateAsync({
        employeeId: employee.id,
        periodYear: parsed.data.periodYear,
        periodMonth: parsed.data.periodMonth,
      });
      setSalarySlip(loaded);
    } catch (error) {
      setSalarySlip(null);
      setSlipError(payrollErrorMessage(error));
    }
  }

  async function handleDownloadEmployeeSlipPdf() {
    if (!salarySlip) {
      return;
    }
    setSlipError("");
    try {
      await downloadSlipPdfMutation.mutateAsync({
        mode: "byPeriod",
        employeeId: employee.id,
        periodYear: salarySlip.periodYear,
        periodMonth: salarySlip.periodMonth,
      });
    } catch (error) {
      setSlipError(payrollErrorMessage(error));
    }
  }

  async function handleSaveUnpaidLeave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLeaveError("");
    setLeaveSuccess("");
    const parsed = recordUnpaidLeaveDatesFormSchema.safeParse({
      startDate: leaveStartDate,
      endDate: leaveEndDate || undefined,
      leavePortion,
      reason: leaveReason,
    });
    if (!parsed.success) {
      setLeaveError(parsed.error.issues[0]?.message ?? "Check the unpaid leave inputs.");
      return;
    }
    try {
      const saved = await recordLeaveMutation.mutateAsync({
        employeeId: employee.id,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate || undefined,
        leavePortion: parsed.data.leavePortion,
        reason: parsed.data.reason || null,
      });
      setLeaveSuccess(
        saved.length === 1 && saved[0]
          ? `Saved unpaid leave on ${saved[0].leaveDate} (${saved[0].leavePortion} day).`
          : `Saved ${saved.length} unpaid leave date(s) from ${parsed.data.startDate} to ${parsed.data.endDate}.`,
      );
      setLeaveEndDate("");
      setLeaveReason("");
    } catch (error) {
      setLeaveError(payrollErrorMessage(error));
    }
  }

  async function handleRemoveUnpaidLeave(leaveDate: string) {
    setLeaveError("");
    setLeaveSuccess("");
    try {
      await deleteLeaveMutation.mutateAsync({
        employeeId: employee.id,
        leaveDate,
      });
      setLeaveSuccess(`Removed unpaid leave on ${leaveDate}.`);
    } catch (error) {
      setLeaveError(payrollErrorMessage(error));
    }
  }

  const nextSalaryBreakdown = nextSalary ? buildNextSalaryBreakdown(nextSalary) : null;

  return (
    <section className="panel-card salary-section" aria-labelledby={sectionHeadingId}>
      <div className="salary-toolbar">
        <div>
          <h2 id={sectionHeadingId} style={{ marginBottom: "2px" }}>Salary and revisions</h2>
          <p className="panel-helper" style={{ margin: 0 }}>
            Click any date range or month to inspect full component amounts.
          </p>
          {employee.status === "INACTIVE" && (
            <p className="cell-subtext">Inactive employees cannot receive new salary revisions.</p>
          )}
        </div>

        <div className="salary-toolbar-controls">
          <form className="lookup-inline" onSubmit={handleLookup} noValidate>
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

          <button
            type="button"
            className="primary-button inline-button"
            disabled={employee.status !== "ACTIVE" || loading}
            onClick={openForm}
          >
            {isInitialForPeriod ? "Assign salary" : "New revision"}
          </button>
        </div>
      </div>

      {formSuccess && <div role="status" className="form-success">{formSuccess}</div>}
      {loadError && <div role="alert" className="form-alert">{loadError}</div>}
      {lookupError && <div role="alert" className="form-alert">{lookupError}</div>}
      {detailError && <div role="alert" className="form-alert">{detailError}</div>}

      {!loading && nextSalary && (
        <div
          className={`next-salary-strip${nextSalary.availability === "UNAVAILABLE" ? " unavailable" : ""}`}
          aria-label="Next salary summary"
        >
          {nextSalary.availability === "UNAVAILABLE" || !nextSalaryBreakdown ? (
            <span className="cell-subtext" style={{ margin: 0 }}>
              {unavailableNextSalaryMessage(nextSalary)}
            </span>
          ) : (
            <>
              <div className="next-salary-meta">
                <div className="next-salary-title-row">
                  <span
                    className={`status-pill ${
                      nextSalary.availability === "SCHEDULED"
                        ? nextSalary.payrollStatus === "FINALIZED"
                          ? "active"
                          : "draft"
                        : "active"
                    }`}
                  >
                    {nextSalary.availability === "SCHEDULED"
                      ? nextSalary.payrollStatus === "FINALIZED"
                        ? "Next payout finalized"
                        : "Next payout draft"
                      : "Next salary estimate"}
                  </span>
                  <strong>
                    {formatPeriodLabel(nextSalary.periodYear!, nextSalary.periodMonth!)}
                  </strong>
                </div>
                <span className="cell-subtext" style={{ margin: 0 }}>
                  {nextSalary.availability === "SCHEDULED"
                    ? `Payday ${nextSalary.paydayDate}`
                    : `Expected payday ${nextSalary.paydayWindowStart} to ${nextSalary.paydayWindowEnd}`}
                  {nextSalary.unpaidLeaveDays && nextSalary.unpaidLeaveDays !== "0"
                    ? ` · ${nextSalary.paidDays} / ${nextSalary.calendarDaysInMonth} paid (${nextSalary.unpaidLeaveDays} unpaid)`
                    : ` · ${nextSalary.eligibleDays} / ${nextSalary.calendarDaysInMonth} days`}
                </span>
              </div>

              <div className="next-salary-metrics">
                <div className="next-salary-metric">
                  <span>Gross</span>
                  <strong>{nextSalary.currencyCode} {formatMoneyDisplay(nextSalary.grossAmount!)}</strong>
                </div>
                <div className="next-salary-metric">
                  <span>Deductions</span>
                  <strong>{nextSalary.currencyCode} {formatMoneyDisplay(nextSalary.deductionsAmount!)}</strong>
                </div>
                <div className="next-salary-metric">
                  <span>Net</span>
                  <strong>{nextSalary.currencyCode} {formatMoneyDisplay(nextSalary.netAmount!)}</strong>
                </div>
                <div className="next-salary-metric">
                  <span>CTC</span>
                  <strong>{nextSalary.currencyCode} {formatMoneyDisplay(nextSalary.ctcAmount!)}</strong>
                </div>
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() => setDetailModal(nextSalaryBreakdown)}
                >
                  View components ({nextSalary.components.length})
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {applicableResult && (
        <section
          className="preview-panel"
          style={{ marginTop: 0, marginBottom: "14px", padding: "12px 16px" }}
          aria-labelledby={applicableHeadingId}
        >
          <div className="panel-header" style={{ marginBottom: "8px" }}>
            <h3 id={applicableHeadingId} style={{ margin: 0 }}>
              Applicable salary ({applicableResult.checkedDate})
            </h3>
            <div className="table-actions-row">
              {applicableResult.structure && (
                <button
                  type="button"
                  className="secondary-button compact-button"
                  onClick={() =>
                    setDetailModal(
                      buildStructureBreakdown(
                        applicableResult.structure!,
                        isStructureEditable(applicableResult.structure!),
                      ),
                    )
                  }
                >
                  View components
                </button>
              )}
              <button
                type="button"
                className="secondary-button compact-button"
                onClick={() => setApplicableResult(null)}
              >
                Clear
              </button>
            </div>
          </div>
          {applicableResult.structure === null ? (
            <p className="empty-state" style={{ margin: 0 }}>
              No active salary structure on {applicableResult.checkedDate}.
            </p>
          ) : (
            <div className="next-salary-metrics">
              <div className="next-salary-metric">
                <span>Effective</span>
                <strong>
                  {applicableResult.structure.effectiveFrom} → {applicableResult.structure.effectiveTo ?? "Present"}
                </strong>
              </div>
              <div className="next-salary-metric">
                <span>Gross</span>
                <strong>
                  {applicableResult.structure.currencyCode} {applicableResult.structure.totals.gross}
                </strong>
              </div>
              <div className="next-salary-metric">
                <span>Net</span>
                <strong>
                  {applicableResult.structure.currencyCode} {applicableResult.structure.totals.net}
                </strong>
              </div>
              <div className="next-salary-metric">
                <span>CTC</span>
                <strong>
                  {applicableResult.structure.currencyCode} {applicableResult.structure.totals.ctc}
                </strong>
              </div>
            </div>
          )}
        </section>
      )}

      <div className="section-tabs" role="tablist" aria-label="Compensation history views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "revisions"}
          className={`section-tab-button${activeTab === "revisions" ? " active" : ""}`}
          onClick={() => setActiveTab("revisions")}
        >
          Salary revisions ({structures.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "payrolls"}
          className={`section-tab-button${activeTab === "payrolls" ? " active" : ""}`}
          onClick={() => setActiveTab("payrolls")}
        >
          Monthly payrolls ({payrollRecords.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "unpaidLeaves"}
          className={`section-tab-button${activeTab === "unpaidLeaves" ? " active" : ""}`}
          onClick={() => setActiveTab("unpaidLeaves")}
        >
          Unpaid leave ({unpaidLeaves.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "salarySlip"}
          className={`section-tab-button${activeTab === "salarySlip" ? " active" : ""}`}
          onClick={() => setActiveTab("salarySlip")}
        >
          Salary slip
        </button>
      </div>

      {loading ? (
        <p className="empty-state">Loading salary history…</p>
      ) : activeTab === "revisions" ? (
        structures.length === 0 ? (
          <p className="empty-state">No salary structures assigned yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date range</th>
                  <th>Source</th>
                  <th>Gross</th>
                  <th>Deductions</th>
                  <th>Net</th>
                  <th>CTC</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {structures.map((structure) => {
                  const editable = isStructureEditable(structure);
                  return (
                    <tr key={structure.id} data-testid="salary-structure-row">
                      <td>
                        <button
                          type="button"
                          className="range-link-button"
                          onClick={() => setDetailModal(buildStructureBreakdown(structure, editable))}
                        >
                          <span>
                            {structure.effectiveFrom} → {structure.effectiveTo ?? "Present"}
                          </span>
                          <span className="range-link-hint">
                            {structure.components.length} component{structure.components.length === 1 ? "" : "s"} · Click for breakdown
                          </span>
                        </button>
                      </td>
                      <td>
                        <div>{structure.sourceTemplateName ?? "Custom"}</div>
                        <div className="cell-subtext">{structure.currencyCode}</div>
                      </td>
                      <td className="mono-cell">{structure.currencyCode} {structure.totals.gross}</td>
                      <td className="mono-cell">{structure.currencyCode} {structure.totals.deductions}</td>
                      <td className="mono-cell">
                        <strong>{structure.currencyCode} {structure.totals.net}</strong>
                      </td>
                      <td className="mono-cell">{structure.currencyCode} {structure.totals.ctc}</td>
                      <td className="nowrap-cell">
                        <span className={structure.status === "ACTIVE" ? "status-pill active" : "status-pill inactive"}>
                          {structure.status}
                        </span>
                      </td>
                      <td className="nowrap-cell">
                        <div className="table-actions-row">
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => setDetailModal(buildStructureBreakdown(structure, editable))}
                          >
                            Details
                          </button>
                          {editable && (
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : activeTab === "payrolls" ? (
        payrollRecords.length === 0 ? (
          <p className="empty-state">No monthly payroll records generated for this employee yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Payday</th>
                  <th>Days</th>
                  <th>Gross</th>
                  <th>Deductions</th>
                  <th>Net</th>
                  <th>CTC</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {payrollRecords.map((record) => (
                  <tr key={record.id} data-testid="employee-payroll-row">
                    <td>
                      <button
                        type="button"
                        className="range-link-button"
                        disabled={detailLoading}
                        onClick={() => void handleOpenPayrollDetail(record)}
                      >
                        <span>{formatPeriodLabel(record.periodYear, record.periodMonth)}</span>
                        <span className="range-link-hint">Click for component breakdown</span>
                      </button>
                    </td>
                    <td className="mono-cell">{record.paydayDate}</td>
                    <td className="mono-cell">
                      {record.paidDays} / {record.calendarDaysInMonth}
                      {record.unpaidLeaveDays !== "0" ? (
                        <div className="cell-subtext">{record.unpaidLeaveDays} unpaid</div>
                      ) : null}
                    </td>
                    <td className="mono-cell">{record.currencyCode} {formatMoneyDisplay(record.grossAmount)}</td>
                    <td className="mono-cell">{record.currencyCode} {formatMoneyDisplay(record.deductionsAmount)}</td>
                    <td className="mono-cell">
                      <strong>{record.currencyCode} {formatMoneyDisplay(record.netAmount)}</strong>
                    </td>
                    <td className="mono-cell">{record.currencyCode} {formatMoneyDisplay(record.ctcAmount)}</td>
                    <td className="nowrap-cell">
                      <span className={`status-pill ${record.status === "FINALIZED" ? "active" : "draft"}`}>
                        {record.status === "FINALIZED" ? "Finalized" : "Draft"}
                      </span>
                    </td>
                    <td className="nowrap-cell">
                      <div className="table-actions-row">
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          disabled={detailLoading}
                          onClick={() => void handleOpenPayrollDetail(record)}
                        >
                          Details
                        </button>
                        <Link
                          to={`/payroll/${record.id}`}
                          className="secondary-button compact-button link-button"
                        >
                          Open
                        </Link>
                        {record.status === "FINALIZED" ? (
                          <Link
                            to={`/payroll/${record.id}/salary-slip`}
                            className="secondary-button compact-button link-button"
                          >
                            Salary slip
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : activeTab === "unpaidLeaves" ? (
        <div className="preview-panel" style={{ marginTop: 0, marginBottom: 0 }}>
          <div className="panel-header" style={{ marginBottom: "8px" }}>
            <h3 style={{ margin: 0 }}>Unpaid leave dates</h3>
            <span className="cell-subtext" style={{ margin: 0 }}>
              Single date (1 or 0.5 day) or date range · locked after payroll finalization
            </span>
          </div>

          <form onSubmit={handleSaveUnpaidLeave} className="draft-toolbar" noValidate>
            <div className="field">
              <label htmlFor={empLeaveStartId}>Start date</label>
              <input
                id={empLeaveStartId}
                type="date"
                value={leaveStartDate}
                onChange={(event) => setLeaveStartDate(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={empLeaveEndId}>End date (optional)</label>
              <input
                id={empLeaveEndId}
                type="date"
                value={leaveEndDate}
                onChange={(event) => {
                  const nextEnd = event.target.value;
                  setLeaveEndDate(nextEnd);
                  if (nextEnd && nextEnd !== leaveStartDate) {
                    setLeavePortion("1");
                  }
                }}
              />
            </div>

            <div className="field">
              <label htmlFor={empLeavePortionId}>Duration</label>
              <Select
                id={empLeavePortionId}
                value={leaveEndDate && leaveEndDate !== leaveStartDate ? "1" : leavePortion}
                disabled={Boolean(leaveEndDate && leaveEndDate !== leaveStartDate)}
                onChange={(nextValue) => setLeavePortion(nextValue as "1" | "0.5")}
                options={[
                  { value: "1", label: "Full day (1)" },
                  { value: "0.5", label: "Half day (0.5)" },
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={empLeaveReasonId}>Reason</label>
              <input
                id={empLeaveReasonId}
                type="text"
                maxLength={255}
                placeholder="Optional note"
                value={leaveReason}
                onChange={(event) => setLeaveReason(event.target.value)}
              />
            </div>

            <button type="submit" className="secondary-button inline-button" disabled={leaveSaving}>
              {leaveSaving ? "Saving..." : "Save unpaid leave"}
            </button>
          </form>

          {leaveError ? (
            <div role="alert" className="form-alert" style={{ marginTop: "8px" }}>
              {leaveError}
            </div>
          ) : null}
          {leaveSuccess ? (
            <div role="status" className="form-success" style={{ marginTop: "8px" }}>
              {leaveSuccess}
            </div>
          ) : null}

          {unpaidLeaves.length === 0 ? (
            <p className="empty-state" style={{ marginTop: "10px", marginBottom: 0 }}>
              No unpaid leave dates recorded for this employee.
            </p>
          ) : (
            <div className="table-scroll" style={{ marginTop: "10px" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Leave date</th>
                    <th>Period</th>
                    <th>Duration</th>
                    <th>Reason</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {unpaidLeaves.map((item) => (
                    <tr key={item.id}>
                      <td className="mono-cell">{item.leaveDate}</td>
                      <td>{formatPeriodLabel(item.periodYear, item.periodMonth)}</td>
                      <td className="mono-cell">
                        {item.leavePortion === "0.5" ? "Half day (0.5)" : "Full day (1)"}
                      </td>
                      <td>{item.reason ?? "—"}</td>
                      <td className="nowrap-cell">
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          disabled={leaveSaving}
                          onClick={() => void handleRemoveUnpaidLeave(item.leaveDate)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <section className="preview-panel" aria-label="Monthly salary slip" style={{ marginTop: 0, marginBottom: 0 }}>
          <div className="panel-header" style={{ marginBottom: "8px" }}>
            <h3 style={{ margin: 0 }}>Monthly salary slip</h3>
            <span className="cell-subtext" style={{ margin: 0 }}>
              Available for months with a finalized payroll payment
            </span>
          </div>

          <form onSubmit={handleGenerateSalarySlip} className="draft-toolbar" noValidate>
            <div className="field">
              <label htmlFor={slipYearId}>Year</label>
              <input
                id={slipYearId}
                type="text"
                inputMode="numeric"
                value={slipYearInput}
                onChange={(event) => setSlipYearInput(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={slipMonthId}>Month</label>
              <Select
                id={slipMonthId}
                value={slipMonthInput}
                onChange={(nextValue) => setSlipMonthInput(nextValue)}
                options={monthNames.map((label, index) => ({
                  value: String(index + 1),
                  label: `${String(index + 1).padStart(2, "0")} — ${label}`,
                }))}
              />
            </div>

            <button type="submit" className="primary-button inline-button" disabled={slipLoading}>
              {slipLoading ? "Generating..." : "Generate salary slip"}
            </button>
          </form>

          {slipError ? (
            <div role="alert" className="form-alert" style={{ marginTop: "10px", marginBottom: 0 }}>
              {slipError}
            </div>
          ) : null}

          {salarySlip ? (
            <div style={{ marginTop: "14px" }}>
              <SalarySlipView
                slip={salarySlip}
                downloading={slipDownloading}
                onDownloadPdf={() => void handleDownloadEmployeeSlipPdf()}
              />
            </div>
          ) : null}
        </section>
      )}

      {detailModal && (
        <Modal
          title={detailModal.title}
          subtitle={detailModal.subtitle}
          onClose={() => setDetailModal(null)}
          size="lg"
        >
          <div className="kpi-grid" style={{ marginBottom: "16px" }}>
            <div className="kpi-card">
              <div className="kpi-label">Gross</div>
              <div className="kpi-value">{detailModal.currencyCode} {formatMoneyDisplay(detailModal.totals.gross)}</div>
              {detailModal.usdTotals?.gross && (
                <div className="kpi-sub">USD {formatMoneyDisplay(detailModal.usdTotals.gross)}</div>
              )}
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Deductions</div>
              <div className="kpi-value">{detailModal.currencyCode} {formatMoneyDisplay(detailModal.totals.deductions)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Net</div>
              <div className="kpi-value">{detailModal.currencyCode} {formatMoneyDisplay(detailModal.totals.net)}</div>
              {detailModal.usdTotals?.net && (
                <div className="kpi-sub">USD {formatMoneyDisplay(detailModal.usdTotals.net)}</div>
              )}
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Employer contrib.</div>
              <div className="kpi-value">{detailModal.currencyCode} {formatMoneyDisplay(detailModal.totals.employerContributions)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">CTC</div>
              <div className="kpi-value">{detailModal.currencyCode} {formatMoneyDisplay(detailModal.totals.ctc)}</div>
              {detailModal.usdTotals?.ctc && (
                <div className="kpi-sub">USD {formatMoneyDisplay(detailModal.usdTotals.ctc)}</div>
              )}
            </div>
          </div>

          {detailModal.appliedFxRate && (
            <p className="cell-subtext" style={{ marginBottom: "12px" }}>
              Applied FX rate: 1 USD = {detailModal.appliedFxRate} {detailModal.currencyCode}
            </p>
          )}

          <div className="table-scroll">
            <table className="data-table data-table-compact">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Component</th>
                  <th>Category</th>
                  <th>Rule</th>
                  <th>Proratable</th>
                  <th>Configured</th>
                  <th>Base</th>
                  <th>Amount</th>
                  {detailModal.usdTotals && <th>USD</th>}
                </tr>
              </thead>
              <tbody>
                {detailModal.components.map((component) => (
                  <tr key={component.key}>
                    <td className="mono-cell">{component.code}</td>
                    <td><strong>{component.name}</strong></td>
                    <td className="nowrap-cell">
                      <span className={categoryBadgeClasses[component.category]}>
                        {categoryLabels[component.category]}
                      </span>
                    </td>
                    <td className="nowrap-cell">
                      {component.calculationType === "FIXED"
                        ? "Fixed"
                        : `% of ${component.percentageBasis ?? "BASIC"}`}
                    </td>
                    <td className="nowrap-cell">{component.isProratable ? "Yes" : "No"}</td>
                    <td className="mono-cell">{component.configuredValue}</td>
                    <td className="mono-cell">{formatMoneyDisplay(component.baseAmount)}</td>
                    <td className="mono-cell">
                      <strong>{detailModal.currencyCode} {formatMoneyDisplay(component.calculatedAmount)}</strong>
                    </td>
                    {detailModal.usdTotals && (
                      <td className="mono-cell">
                        {component.calculatedAmountUsd
                          ? `USD ${formatMoneyDisplay(component.calculatedAmountUsd)}`
                          : "—"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="form-actions" style={{ marginTop: "16px" }}>
            {detailModal.editableStructure && (
              <button
                type="button"
                className="primary-button inline-button"
                onClick={() => openEditForm(detailModal.editableStructure!)}
              >
                Edit revision
              </button>
            )}
            {detailModal.payrollRecordId && (
              <Link
                to={`/payroll/${detailModal.payrollRecordId}`}
                className="primary-button inline-button link-button"
              >
                Open in Payroll
              </Link>
            )}
            <button
              type="button"
              className="secondary-button"
              onClick={() => setDetailModal(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}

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
    </section>
  );
}
