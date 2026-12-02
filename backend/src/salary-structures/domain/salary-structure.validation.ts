import { parseIsoCalendarDate } from "../../employees/domain/employee.validation.js";
import type { Employee } from "../../employees/domain/employee.types.js";
import { compareFractions, parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import { calculateMonthlySalary } from "../../salary-calculation/domain/salary-calculator.js";
import type { Currency, SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import { SalaryStructureError } from "./salary-structure.errors.js";
import type {
  AssignSalaryStructureInput,
  FinalizedPayrollPeriod,
  NormalizedStructureComponentSnapshot,
  SalaryStructure,
  SalaryStructureComponentInput,
} from "./salary-structure.types.js";

const ZERO = { numerator: 0n, denominator: 1n };

export function dayBeforeIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day - 1));
  return dt.toISOString().slice(0, 10);
}

function monthRange(periodYear: number, periodMonth: number): { start: string; end: string } {
  const monthText = String(periodMonth).padStart(2, "0");
  const lastDay = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
  return {
    start: `${periodYear}-${monthText}-01`,
    end: `${periodYear}-${monthText}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function normalizeStructureCurrency(currencyCode: string): string {
  const normalized = currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new SalaryStructureError("UNSUPPORTED_CURRENCY", "Currency code must be a 3-letter ISO code");
  }
  return normalized;
}

function resolveSnapshotValue(
  component: SalaryComponent,
  currencyCode: string,
  overrideValue: string | number | undefined,
): string {
  let raw: string | number;
  if (overrideValue !== undefined) {
    raw = overrideValue;
  } else {
    if (component.calculationType === "FIXED" && component.defaultCurrencyCode !== currencyCode) {
      throw new SalaryStructureError(
        "FIXED_COMPONENT_CURRENCY_MISMATCH",
        `Component ${component.code} fixed default is in ${component.defaultCurrencyCode ?? "another currency"}; provide an explicit value in ${currencyCode}`,
      );
    }
    raw = component.defaultValue;
  }

  let fraction;
  try {
    fraction = parseDecimalFraction(raw);
  } catch {
    throw new SalaryStructureError("INVALID_STRUCTURE_DATA", `Invalid value for component ${component.code}`);
  }
  const cmp = compareFractions(fraction, ZERO);
  if (cmp < 0) {
    throw new SalaryStructureError("INVALID_STRUCTURE_DATA", `Value for component ${component.code} cannot be negative`);
  }
  if (component.code === "BASIC" && cmp <= 0) {
    throw new SalaryStructureError("INVALID_BASIC_COMPONENT", "BASIC component value must be strictly positive");
  }
  return typeof raw === "number" ? String(raw) : raw.trim();
}

export function buildStructureComponentSnapshots(
  items: SalaryStructureComponentInput[],
  catalogComponents: SalaryComponent[],
  currency: Currency,
): NormalizedStructureComponentSnapshot[] {
  if (items.length === 0) {
    throw new SalaryStructureError("BASIC_COMPONENT_REQUIRED", "Salary structure must include BASIC component");
  }

  const catalogById = new Map(catalogComponents.map((c) => [c.id, c]));
  const seenIds = new Set<string>();
  const snapshots: NormalizedStructureComponentSnapshot[] = [];
  let hasBasic = false;

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (seenIds.has(item.componentId)) {
      throw new SalaryStructureError("DUPLICATE_STRUCTURE_COMPONENT", "Duplicate components are not allowed");
    }
    seenIds.add(item.componentId);

    const component = catalogById.get(item.componentId);
    if (!component) {
      throw new SalaryStructureError("COMPONENT_NOT_FOUND", `Salary component not found: ${item.componentId}`);
    }
    if (!component.isActive) {
      throw new SalaryStructureError(
        "INACTIVE_COMPONENT_NOT_ALLOWED",
        `Inactive component ${component.code} cannot be newly assigned`,
      );
    }

    const value = resolveSnapshotValue(component, currency.code, item.value);
    if (component.code === "BASIC") {
      if (component.category !== "EARNING" || component.calculationType !== "FIXED") {
        throw new SalaryStructureError("INVALID_BASIC_COMPONENT", "BASIC must be a fixed earning component");
      }
      hasBasic = true;
    }

    snapshots.push({
      componentId: component.id,
      componentCode: component.code,
      componentName: component.name,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      value,
      sortOrder: item.sortOrder ?? index + 1,
    });
  }

  if (!hasBasic) {
    throw new SalaryStructureError("BASIC_COMPONENT_REQUIRED", "Salary structure must include BASIC component");
  }

  calculateMonthlySalary({
    currencyCode: currency.code,
    currencyPrecision: currency.decimalPrecision,
    components: snapshots.map((snapshot) => ({
      code: snapshot.componentCode,
      name: snapshot.componentName,
      category: snapshot.category,
      calculationType: snapshot.calculationType,
      percentageBasis: snapshot.percentageBasis,
      value: snapshot.value,
    })),
  });

  return snapshots;
}

export function assertNoFinalizedPeriodConflict(
  effectiveFrom: string,
  effectiveTo: string | null,
  finalizedPeriods: FinalizedPayrollPeriod[],
  message: string,
): void {
  const upperBound = effectiveTo ?? "9999-12-31";
  for (const period of finalizedPeriods) {
    const range = monthRange(period.periodYear, period.periodMonth);
    if (range.start <= upperBound && range.end >= effectiveFrom) {
      throw new SalaryStructureError("FINALIZED_PERIOD_CONFLICT", message);
    }
  }
}

export function assertCanEditStructure(params: {
  existing: SalaryStructure;
  employee: Employee;
  currencyCode: string;
  activePeriodStructures: SalaryStructure[];
  finalizedPeriods: FinalizedPayrollPeriod[];
}): { employmentPeriodId: string } {
  const { existing, employee, currencyCode, activePeriodStructures, finalizedPeriods } = params;
  if (existing.status !== "ACTIVE") {
    throw new SalaryStructureError(
      "STRUCTURE_ALREADY_INVALIDATED",
      "Invalidated salary structures cannot be edited",
    );
  }
  if (employee.status !== "ACTIVE") {
    throw new SalaryStructureError("EMPLOYEE_INACTIVE", "Inactive employees cannot have salary structures edited");
  }
  const openPeriod = employee.employmentPeriods.find((period) => period.endDate === null);
  if (!openPeriod || existing.employmentPeriodId !== openPeriod.id) {
    throw new SalaryStructureError("EMPLOYEE_INACTIVE", "Only structures in the active employment period can be edited");
  }
  const otherActive = activePeriodStructures.filter((item) => item.id !== existing.id);
  if (otherActive.length > 0 && otherActive[0].currencyCode !== currencyCode) {
    throw new SalaryStructureError(
      "SALARY_CURRENCY_MISMATCH",
      `Salary revisions for this employment period must use ${otherActive[0].currencyCode}`,
    );
  }
  assertNoFinalizedPeriodConflict(
    existing.effectiveFrom,
    existing.effectiveTo,
    finalizedPeriods,
    "Cannot edit a salary structure that covers finalized payroll",
  );
  return { employmentPeriodId: openPeriod.id };
}

export function planRevisionTimeline(params: {
  employee: Employee;
  currencyCode: string;
  effectiveFromInput: string;
  activePeriodStructures: SalaryStructure[];
  finalizedPeriods: FinalizedPayrollPeriod[];
}): {
  employmentPeriodId: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  predecessorToClose: { id: string; effectiveTo: string } | null;
} {
  const { employee, currencyCode, effectiveFromInput, activePeriodStructures, finalizedPeriods } = params;
  if (employee.status !== "ACTIVE") {
    throw new SalaryStructureError("EMPLOYEE_INACTIVE", "Inactive employees cannot receive new salary revisions");
  }
  const openPeriod = employee.employmentPeriods.find((period) => period.endDate === null);
  if (!openPeriod) {
    throw new SalaryStructureError("EMPLOYEE_INACTIVE", "Employee has no active employment period");
  }

  let effectiveFrom: string;
  try {
    effectiveFrom = parseIsoCalendarDate(effectiveFromInput, "effectiveFrom");
  } catch {
    throw new SalaryStructureError("INVALID_EFFECTIVE_DATE", "effectiveFrom must be a valid YYYY-MM-DD date");
  }

  const ordered = activePeriodStructures
    .slice()
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));

  let effectiveTo: string | null = null;
  let predecessorToClose: { id: string; effectiveTo: string } | null = null;

  if (ordered.length === 0) {
    if (effectiveFrom !== openPeriod.startDate) {
      throw new SalaryStructureError(
        "INVALID_EFFECTIVE_DATE",
        "Initial salary assignment must start on the employment period start date",
      );
    }
  } else {
    if (ordered[0].currencyCode !== currencyCode) {
      throw new SalaryStructureError(
        "SALARY_CURRENCY_MISMATCH",
        `Salary revisions for this employment period must use ${ordered[0].currencyCode}`,
      );
    }
    if (!effectiveFrom.endsWith("-01")) {
      throw new SalaryStructureError(
        "INVALID_EFFECTIVE_DATE",
        "Salary revisions must take effect on the first day of a calendar month",
      );
    }
    if (effectiveFrom <= openPeriod.startDate) {
      throw new SalaryStructureError(
        "INVALID_EFFECTIVE_DATE",
        "Revision effective date must be after the initial employment period start date",
      );
    }
    if (ordered.some((item) => item.effectiveFrom === effectiveFrom)) {
      throw new SalaryStructureError(
        "OVERLAPPING_REVISION",
        "A salary structure already starts on this effective date",
      );
    }

    const predecessor = [...ordered].reverse().find((item) => item.effectiveFrom < effectiveFrom) ?? null;
    const successor = ordered.find((item) => item.effectiveFrom > effectiveFrom) ?? null;

    if (!predecessor) {
      throw new SalaryStructureError(
        "INVALID_EFFECTIVE_DATE",
        "Revision effective date cannot precede the initial salary assignment",
      );
    }

    predecessorToClose = {
      id: predecessor.id,
      effectiveTo: dayBeforeIsoDate(effectiveFrom),
    };
    effectiveTo = successor ? dayBeforeIsoDate(successor.effectiveFrom) : null;
  }

  assertNoFinalizedPeriodConflict(
    effectiveFrom,
    effectiveTo,
    finalizedPeriods,
    "Cannot backdate a salary revision into a period with finalized payroll",
  );

  return {
    employmentPeriodId: openPeriod.id,
    effectiveFrom,
    effectiveTo,
    predecessorToClose,
  };
}

export function extractRequestedComponentIds(
  input: AssignSalaryStructureInput,
  templateComponents: SalaryStructureComponentInput[],
): SalaryStructureComponentInput[] {
  if (input.components !== undefined) {
    return input.components;
  }
  if (templateComponents.length === 0) {
    throw new SalaryStructureError("BASIC_COMPONENT_REQUIRED", "Salary structure components are required");
  }
  return templateComponents;
}
