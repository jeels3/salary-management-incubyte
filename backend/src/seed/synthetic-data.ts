import type {
  CalculationType,
  ComponentCategory,
  EmployeeStatus,
  EmploymentType,
  PayrollStatus,
  PercentageBasis,
  SalaryStructureStatus,
} from "../generated/prisma/client.js";
import { calculateMonthlyPayroll } from "../payroll/domain/payroll-calculator.js";
import {
  calculateEligibleDays,
  computePaydayDate,
  getPeriodBounds,
} from "../payroll/domain/payroll-calendar.js";
import { dayBeforeIsoDate } from "../salary-structures/domain/salary-structure.validation.js";

export const DEFAULT_SYNTHETIC_EMPLOYEE_COUNT = 10_000;

export const SUPPORTED_CURRENCIES = [
  { code: "USD", name: "US Dollar", decimalPrecision: 2, isActive: true },
  { code: "INR", name: "Indian Rupee", decimalPrecision: 2, isActive: true },
  { code: "EUR", name: "Euro", decimalPrecision: 2, isActive: true },
  { code: "GBP", name: "British Pound", decimalPrecision: 2, isActive: true },
  { code: "SGD", name: "Singapore Dollar", decimalPrecision: 2, isActive: true },
  { code: "AED", name: "UAE Dirham", decimalPrecision: 2, isActive: true },
  { code: "JPY", name: "Japanese Yen", decimalPrecision: 0, isActive: true },
  { code: "KWD", name: "Kuwaiti Dinar", decimalPrecision: 3, isActive: true },
] as const;

interface CountryProfile {
  country: string;
  currencyCode: string;
  decimalPrecision: number;
  ratePerUsd: string | null;
  weight: number;
  baseMonthlyBasic: number;
  allowanceAmount: number;
  bonusAmount: number;
  healthInsuranceAmount: number;
  employerWelfareAmount: number;
}

const COUNTRY_PROFILES: readonly CountryProfile[] = [
  {
    country: "United States",
    currencyCode: "USD",
    decimalPrecision: 2,
    ratePerUsd: null,
    weight: 25,
    baseMonthlyBasic: 5200,
    allowanceAmount: 500,
    bonusAmount: 400,
    healthInsuranceAmount: 180,
    employerWelfareAmount: 250,
  },
  {
    country: "India",
    currencyCode: "INR",
    decimalPrecision: 2,
    ratePerUsd: "84.500000",
    weight: 30,
    baseMonthlyBasic: 85000,
    allowanceAmount: 12000,
    bonusAmount: 8000,
    healthInsuranceAmount: 2500,
    employerWelfareAmount: 3000,
  },
  {
    country: "United Kingdom",
    currencyCode: "GBP",
    decimalPrecision: 2,
    ratePerUsd: "0.790000",
    weight: 12,
    baseMonthlyBasic: 3600,
    allowanceAmount: 350,
    bonusAmount: 280,
    healthInsuranceAmount: 90,
    employerWelfareAmount: 160,
  },
  {
    country: "Germany",
    currencyCode: "EUR",
    decimalPrecision: 2,
    ratePerUsd: "0.920000",
    weight: 10,
    baseMonthlyBasic: 4100,
    allowanceAmount: 400,
    bonusAmount: 300,
    healthInsuranceAmount: 150,
    employerWelfareAmount: 200,
  },
  {
    country: "Singapore",
    currencyCode: "SGD",
    decimalPrecision: 2,
    ratePerUsd: "1.340000",
    weight: 8,
    baseMonthlyBasic: 5800,
    allowanceAmount: 550,
    bonusAmount: 450,
    healthInsuranceAmount: 140,
    employerWelfareAmount: 220,
  },
  {
    country: "United Arab Emirates",
    currencyCode: "AED",
    decimalPrecision: 2,
    ratePerUsd: "3.672500",
    weight: 6,
    baseMonthlyBasic: 14500,
    allowanceAmount: 1800,
    bonusAmount: 1200,
    healthInsuranceAmount: 350,
    employerWelfareAmount: 500,
  },
  {
    country: "Japan",
    currencyCode: "JPY",
    decimalPrecision: 0,
    ratePerUsd: "152.000000",
    weight: 5,
    baseMonthlyBasic: 420000,
    allowanceAmount: 35000,
    bonusAmount: 30000,
    healthInsuranceAmount: 12000,
    employerWelfareAmount: 18000,
  },
  {
    country: "Kuwait",
    currencyCode: "KWD",
    decimalPrecision: 3,
    ratePerUsd: "0.307000",
    weight: 4,
    baseMonthlyBasic: 1100,
    allowanceAmount: 120,
    bonusAmount: 90,
    healthInsuranceAmount: 25,
    employerWelfareAmount: 45,
  },
];

interface DepartmentCatalogEntry {
  name: string;
  jobTitles: readonly string[];
  salaryMultiplier: number;
}

const DEPARTMENTS: readonly DepartmentCatalogEntry[] = [
  {
    name: "Engineering",
    jobTitles: ["Software Engineer", "Senior Engineer", "Staff Engineer", "QA Engineer"],
    salaryMultiplier: 1.25,
  },
  {
    name: "Product",
    jobTitles: ["Product Manager", "Senior Product Manager", "Product Designer", "UX Researcher"],
    salaryMultiplier: 1.2,
  },
  {
    name: "Sales",
    jobTitles: ["Account Executive", "Sales Representative", "Enterprise AE", "Solutions Consultant"],
    salaryMultiplier: 1.1,
  },
  {
    name: "Operations",
    jobTitles: ["Operations Specialist", "Operations Manager", "Logistics Coordinator", "Supply Analyst"],
    salaryMultiplier: 0.92,
  },
  {
    name: "Finance",
    jobTitles: ["Financial Analyst", "Senior Accountant", "Payroll Specialist", "Controller"],
    salaryMultiplier: 1.05,
  },
  {
    name: "Human Resources",
    jobTitles: ["HR Generalist", "Talent Partner", "People Operations Lead", "Compensation Analyst"],
    salaryMultiplier: 0.95,
  },
  {
    name: "Customer Success",
    jobTitles: ["Customer Success Manager", "Support Specialist", "Onboarding Lead", "Technical Support"],
    salaryMultiplier: 0.88,
  },
  {
    name: "Legal",
    jobTitles: ["Legal Counsel", "Compliance Officer", "Contracts Specialist", "Privacy Analyst"],
    salaryMultiplier: 1.18,
  },
];

const FIRST_NAMES = [
  "Aarav", "Aditi", "Alex", "Amara", "Amelia", "Ananya", "Arjun", "Benjamin",
  "Charlotte", "Daniel", "Diya", "Elena", "Ethan", "Fatima", "Gabriel", "Hannah",
  "Haruki", "Ibrahim", "Ishaan", "James", "Kavya", "Kenji", "Layla", "Liam",
  "Lucas", "Maya", "Meera", "Muhammad", "Nadia", "Noah", "Noor", "Oliver",
  "Priya", "Rohan", "Sakura", "Sara", "Siddharth", "Sophia", "Tariq", "Yuki",
] as const;

const LAST_NAMES = [
  "Ahmed", "Al-Mansoor", "Al-Sabah", "Bhat", "Brown", "Chen", "Das", "Davies",
  "Fischer", "Garcia", "Gupta", "Hassan", "Ito", "Joshi", "Kapoor", "Khan",
  "Kim", "Kulkarni", "Lee", "Lim", "Martinez", "Mehta", "Miller", "Mueller",
  "Nair", "Nakamura", "Patel", "Rao", "Reddy", "Schmidt", "Shah", "Sharma",
  "Singh", "Smith", "Tan", "Tanaka", "Verma", "Weber", "Wilson", "Wong",
] as const;

interface ComponentSeedDefinition {
  code: string;
  name: string;
  description: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  defaultValue: string;
  defaultCurrencyCode: string | null;
  isProratable: boolean;
}

const COMPONENT_DEFINITIONS: readonly ComponentSeedDefinition[] = [
  {
    code: "BASIC",
    name: "Basic Salary",
    description: "Core monthly fixed salary",
    category: "EARNING",
    calculationType: "FIXED",
    percentageBasis: null,
    defaultValue: "3000.00",
    defaultCurrencyCode: "USD",
    isProratable: true,
  },
  {
    code: "HRA",
    name: "Housing Allowance",
    description: "Housing allowance calculated as percentage of basic salary",
    category: "EARNING",
    calculationType: "PERCENTAGE",
    percentageBasis: "BASIC",
    defaultValue: "20.00",
    defaultCurrencyCode: null,
    isProratable: true,
  },
  {
    code: "ALLOWANCE",
    name: "Special Allowance",
    description: "Monthly fixed special allowance",
    category: "EARNING",
    calculationType: "FIXED",
    percentageBasis: null,
    defaultValue: "300.00",
    defaultCurrencyCode: "USD",
    isProratable: true,
  },
  {
    code: "BONUS_FIXED",
    name: "Performance Bonus",
    description: "Non-prorated monthly performance bonus",
    category: "EARNING",
    calculationType: "FIXED",
    percentageBasis: null,
    defaultValue: "250.00",
    defaultCurrencyCode: "USD",
    isProratable: false,
  },
  {
    code: "INCOME_TAX",
    name: "Income Tax Withholding",
    description: "Monthly tax deduction calculated on gross earnings",
    category: "DEDUCTION",
    calculationType: "PERCENTAGE",
    percentageBasis: "GROSS",
    defaultValue: "10.00",
    defaultCurrencyCode: null,
    isProratable: true,
  },
  {
    code: "HEALTH_INS",
    name: "Health Insurance",
    description: "Fixed monthly medical coverage contribution",
    category: "DEDUCTION",
    calculationType: "FIXED",
    percentageBasis: null,
    defaultValue: "80.00",
    defaultCurrencyCode: "USD",
    isProratable: false,
  },
  {
    code: "EMP_PF",
    name: "Employer Retirement Contribution",
    description: "Employer pension/provident fund contribution",
    category: "EMPLOYER_CONTRIBUTION",
    calculationType: "PERCENTAGE",
    percentageBasis: "BASIC",
    defaultValue: "12.00",
    defaultCurrencyCode: null,
    isProratable: true,
  },
  {
    code: "EMP_WELFARE",
    name: "Employer Welfare Contribution",
    description: "Fixed employer benefit contribution",
    category: "EMPLOYER_CONTRIBUTION",
    calculationType: "FIXED",
    percentageBasis: null,
    defaultValue: "100.00",
    defaultCurrencyCode: "USD",
    isProratable: false,
  },
];

const PAYROLL_PERIODS: readonly { year: number; month: number; paydayDay: number }[] = [
  { year: 2026, month: 9, paydayDay: 5 },
  { year: 2026, month: 10, paydayDay: 5 },
];

const FX_EFFECTIVE_DATE = "2025-01-01";
const REVISION_EFFECTIVE_DATE = "2026-01-01";

export interface SeedCurrencyRow {
  code: string;
  name: string;
  decimalPrecision: number;
  isActive: boolean;
}

export interface SeedFxRateRow {
  id: string;
  currencyCode: string;
  ratePerUsd: string;
  effectiveDate: string;
}

export interface SeedSalaryComponentRow extends ComponentSeedDefinition {
  id: string;
  isActive: boolean;
}

export interface SeedSalaryTemplateRow {
  id: string;
  name: string;
  description: string;
  currencyCode: string;
  isActive: boolean;
}

export interface SeedSalaryTemplateComponentRow {
  id: string;
  templateId: string;
  componentId: string;
  value: string;
  sortOrder: number;
}

export interface SeedEmployeeRow {
  id: string;
  employeeCode: string;
  email: string;
  fullName: string;
  country: string;
  department: string;
  jobTitle: string;
  employmentType: EmploymentType;
  status: EmployeeStatus;
}

export interface SeedEmploymentPeriodRow {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string | null;
}

export interface SeedSalaryStructureRow {
  id: string;
  employeeId: string;
  employmentPeriodId: string;
  sourceTemplateId: string;
  currencyCode: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: SalaryStructureStatus;
}

export interface SeedSalaryStructureComponentRow {
  id: string;
  salaryStructureId: string;
  componentId: string;
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  value: string;
  sortOrder: number;
}

export interface SeedUnpaidLeaveRecordRow {
  id: string;
  employeeId: string;
  periodYear: number;
  periodMonth: number;
  unpaidDays: string;
  reason: string;
}

export interface SeedUnpaidLeaveEntryRow {
  id: string;
  employeeId: string;
  leaveDate: string;
  periodYear: number;
  periodMonth: number;
  leavePortion: string;
  reason: string;
}

export interface SeedPayrollRecordRow {
  id: string;
  employeeId: string;
  employmentPeriodId: string;
  salaryStructureId: string;
  fxRateId: string | null;
  periodYear: number;
  periodMonth: number;
  paydayDay: number;
  paydayDate: string;
  status: PayrollStatus;
  employeeCodeSnapshot: string;
  employeeNameSnapshot: string;
  countrySnapshot: string;
  departmentSnapshot: string;
  jobTitleSnapshot: string;
  employmentTypeSnapshot: EmploymentType;
  eligibleDays: number;
  unpaidLeaveDays: string;
  paidDays: string;
  calendarDaysInMonth: number;
  currencyCode: string;
  appliedFxRate: string | null;
  grossAmount: string;
  deductionsAmount: string;
  netAmount: string;
  employerContributionsAmount: string;
  ctcAmount: string;
  grossUsd: string | null;
  deductionsUsd: string | null;
  netUsd: string | null;
  employerContributionsUsd: string | null;
  ctcUsd: string | null;
  calculatedAt: string;
  finalizedAt: string;
}

export interface SeedPayrollRecordComponentRow {
  id: string;
  payrollRecordId: string;
  componentCode: string;
  componentName: string;
  category: ComponentCategory;
  calculationType: CalculationType;
  percentageBasis: PercentageBasis | null;
  isProratable: boolean;
  configuredValue: string;
  baseAmount: string;
  calculatedAmount: string;
  calculatedAmountUsd: string | null;
  sortOrder: number;
}

export interface SyntheticDataset {
  currencies: SeedCurrencyRow[];
  fxRates: SeedFxRateRow[];
  salaryComponents: SeedSalaryComponentRow[];
  salaryTemplates: SeedSalaryTemplateRow[];
  salaryTemplateComponents: SeedSalaryTemplateComponentRow[];
  employees: SeedEmployeeRow[];
  employmentPeriods: SeedEmploymentPeriodRow[];
  salaryStructures: SeedSalaryStructureRow[];
  salaryStructureComponents: SeedSalaryStructureComponentRow[];
  unpaidLeaveRecords: SeedUnpaidLeaveRecordRow[];
  unpaidLeaveEntries: SeedUnpaidLeaveEntryRow[];
  payrollRecords: SeedPayrollRecordRow[];
  payrollRecordComponents: SeedPayrollRecordComponentRow[];
}

export interface SyntheticDatasetOptions {
  employeeCount?: number;
}

const UUID_TAG = {
  fxRate: 0x10000001,
  salaryComponent: 0x10000002,
  salaryTemplate: 0x10000003,
  templateComponent: 0x10000004,
  employee: 0x10000005,
  employmentPeriod: 0x10000006,
  salaryStructure: 0x10000007,
  structureComponent: 0x10000008,
  unpaidLeaveRecord: 0x10000009,
  unpaidLeaveEntry: 0x1000000a,
  payrollRecord: 0x1000000b,
  payrollRecordComponent: 0x1000000c,
} as const;

function deterministicUuid(tag: number, primary: number, secondary = 0): string {
  const part1 = (tag >>> 0).toString(16).padStart(8, "0");
  const primaryHex = (primary >>> 0).toString(16).padStart(7, "0");
  const part2 = primaryHex.slice(0, 4);
  const part3 = `4${primaryHex.slice(4, 7)}`;
  const secondaryHex = BigInt(secondary).toString(16).padStart(15, "0");
  const part4 = `8${secondaryHex.slice(0, 3)}`;
  const part5 = secondaryHex.slice(3, 15);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

function formatMoney(amount: number, decimalPrecision: number): string {
  const factor = 10 ** decimalPrecision;
  const rounded = Math.round(amount * factor) / factor;
  return rounded.toFixed(decimalPrecision);
}

function pickCountryProfile(index: number): CountryProfile {
  const slot = index % 100;
  let cumulative = 0;
  for (const profile of COUNTRY_PROFILES) {
    cumulative += profile.weight;
    if (slot < cumulative) {
      return profile;
    }
  }
  return COUNTRY_PROFILES[0]!;
}

function pickEmploymentType(index: number): EmploymentType {
  const slot = index % 20;
  if (slot < 16) {
    return "FULL_TIME";
  }
  if (slot < 18) {
    return "PART_TIME";
  }
  return "CONTRACT";
}

function employmentTypeMultiplier(type: EmploymentType): number {
  switch (type) {
    case "FULL_TIME":
      return 1;
    case "PART_TIME":
      return 0.6;
    case "CONTRACT":
      return 1.1;
  }
}

function buildJoiningDate(index: number): string {
  if (index % 50 === 49) {
    const day = 8 + (index % 15);
    return `2026-10-${String(day).padStart(2, "0")}`;
  }
  const year = 2022 + (index % 4);
  const month = 1 + ((index * 7) % 12);
  const day = 1 + ((index * 3) % 27);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function buildTerminationDate(index: number, joiningDate: string): string {
  if (joiningDate >= "2026-08-01") {
    return "2026-10-28";
  }
  const month = index % 2 === 0 ? "09" : "10";
  const day = 12 + (index % 15);
  const candidate = `2026-${month}-${String(day).padStart(2, "0")}`;
  return candidate >= joiningDate ? candidate : "2026-10-28";
}

function buildComponentValueMap(
  profile: CountryProfile,
  scale: number,
  employmentType: EmploymentType,
): Map<string, string> {
  const { decimalPrecision } = profile;
  const isPartTime = employmentType === "PART_TIME";
  const hraPercent = isPartTime ? "15.00" : "20.00";
  const taxPercent = scale > 1.35 ? "14.00" : scale > 1.1 ? "12.00" : "10.00";
  return new Map<string, string>([
    ["BASIC", formatMoney(profile.baseMonthlyBasic * scale, decimalPrecision)],
    ["HRA", hraPercent],
    ["ALLOWANCE", formatMoney(profile.allowanceAmount * scale, decimalPrecision)],
    ["BONUS_FIXED", formatMoney(profile.bonusAmount * scale, decimalPrecision)],
    ["INCOME_TAX", taxPercent],
    ["HEALTH_INS", formatMoney(profile.healthInsuranceAmount, decimalPrecision)],
    ["EMP_PF", "12.00"],
    ["EMP_WELFARE", formatMoney(profile.employerWelfareAmount, decimalPrecision)],
  ]);
}

function buildStructureComponents(
  salaryStructureId: string,
  structurePrimaryKey: number,
  salaryComponents: readonly SeedSalaryComponentRow[],
  valueByCode: ReadonlyMap<string, string>,
): SeedSalaryStructureComponentRow[] {
  const rows: SeedSalaryStructureComponentRow[] = [];
  for (let order = 0; order < salaryComponents.length; order += 1) {
    const component = salaryComponents[order]!;
    rows.push({
      id: deterministicUuid(UUID_TAG.structureComponent, structurePrimaryKey, order),
      salaryStructureId,
      componentId: component.id,
      componentCode: component.code,
      componentName: component.name,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      isProratable: component.isProratable,
      value: valueByCode.get(component.code) ?? component.defaultValue,
      sortOrder: order + 1,
    });
  }
  return rows;
}

function selectActiveStructureForPeriod(
  structures: readonly SeedSalaryStructureRow[],
  periodStart: string,
  periodEnd: string,
): SeedSalaryStructureRow | null {
  const matching = structures
    .filter(
      (structure) =>
        structure.status === "ACTIVE" &&
        structure.effectiveFrom <= periodEnd &&
        (structure.effectiveTo === null || structure.effectiveTo >= periodStart),
    )
    .sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom));
  return matching[0] ?? null;
}

export function generateSyntheticDataset(options: SyntheticDatasetOptions = {}): SyntheticDataset {
  const employeeCount = options.employeeCount ?? DEFAULT_SYNTHETIC_EMPLOYEE_COUNT;
  const currencies: SeedCurrencyRow[] = SUPPORTED_CURRENCIES.map((currency) => ({ ...currency }));

  const fxRates: SeedFxRateRow[] = [];
  const fxRateByCurrency = new Map<string, SeedFxRateRow>();
  for (let profileIndex = 0; profileIndex < COUNTRY_PROFILES.length; profileIndex += 1) {
    const profile = COUNTRY_PROFILES[profileIndex]!;
    if (profile.ratePerUsd !== null) {
      const fxRow: SeedFxRateRow = {
        id: deterministicUuid(UUID_TAG.fxRate, profileIndex),
        currencyCode: profile.currencyCode,
        ratePerUsd: profile.ratePerUsd,
        effectiveDate: FX_EFFECTIVE_DATE,
      };
      fxRates.push(fxRow);
      fxRateByCurrency.set(profile.currencyCode, fxRow);
    }
  }

  const salaryComponents: SeedSalaryComponentRow[] = COMPONENT_DEFINITIONS.map(
    (definition, componentIndex) => ({
      ...definition,
      id: deterministicUuid(UUID_TAG.salaryComponent, componentIndex),
      isActive: true,
    }),
  );

  const salaryTemplates: SeedSalaryTemplateRow[] = [];
  const salaryTemplateComponents: SeedSalaryTemplateComponentRow[] = [];
  const templateIdByCountry = new Map<string, string>();

  for (let profileIndex = 0; profileIndex < COUNTRY_PROFILES.length; profileIndex += 1) {
    const profile = COUNTRY_PROFILES[profileIndex]!;
    const templateId = deterministicUuid(UUID_TAG.salaryTemplate, profileIndex);
    templateIdByCountry.set(profile.country, templateId);
    salaryTemplates.push({
      id: templateId,
      name: `${profile.country} Standard (${profile.currencyCode})`,
      description: `Standard monthly compensation template for ${profile.country}`,
      currencyCode: profile.currencyCode,
      isActive: true,
    });

    const templateValues = buildComponentValueMap(profile, 1, "FULL_TIME");
    for (let order = 0; order < salaryComponents.length; order += 1) {
      const component = salaryComponents[order]!;
      salaryTemplateComponents.push({
        id: deterministicUuid(UUID_TAG.templateComponent, profileIndex, order),
        templateId,
        componentId: component.id,
        value: templateValues.get(component.code) ?? component.defaultValue,
        sortOrder: order + 1,
      });
    }
  }

  const employees: SeedEmployeeRow[] = [];
  const employmentPeriods: SeedEmploymentPeriodRow[] = [];
  const salaryStructures: SeedSalaryStructureRow[] = [];
  const salaryStructureComponents: SeedSalaryStructureComponentRow[] = [];
  const unpaidLeaveRecords: SeedUnpaidLeaveRecordRow[] = [];
  const unpaidLeaveEntries: SeedUnpaidLeaveEntryRow[] = [];
  const payrollRecords: SeedPayrollRecordRow[] = [];
  const payrollRecordComponents: SeedPayrollRecordComponentRow[] = [];

  for (let index = 0; index < employeeCount; index += 1) {
    const profile = pickCountryProfile(index);
    const department = DEPARTMENTS[(index * 3 + Math.floor(index / 8)) % DEPARTMENTS.length]!;
    const jobTitle = department.jobTitles[(index + Math.floor(index / 16)) % department.jobTitles.length]!;
    const employmentType = pickEmploymentType(index);
    const isInactive = index % 20 === 19;
    const status: EmployeeStatus = isInactive ? "INACTIVE" : "ACTIVE";
    const joiningDate = buildJoiningDate(index);
    const endDate = isInactive ? buildTerminationDate(index, joiningDate) : null;

    const firstName = FIRST_NAMES[index % FIRST_NAMES.length]!;
    const lastName = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length]!;
    const codeNumber = String(index + 1).padStart(5, "0");

    const employeeId = deterministicUuid(UUID_TAG.employee, index);
    const employee: SeedEmployeeRow = {
      id: employeeId,
      employeeCode: `ACME-${codeNumber}`,
      email: `employee.${codeNumber}@acme.test`,
      fullName: `${firstName} ${lastName}`,
      country: profile.country,
      department: department.name,
      jobTitle,
      employmentType,
      status,
    };
    employees.push(employee);

    const periodId = deterministicUuid(UUID_TAG.employmentPeriod, index);
    employmentPeriods.push({
      id: periodId,
      employeeId,
      startDate: joiningDate,
      endDate,
    });

    const bandFactor = 0.85 + ((index % 11) * 0.05);
    const baseScale =
      department.salaryMultiplier * employmentTypeMultiplier(employmentType) * bandFactor;

    const hasRevision =
      !isInactive && joiningDate < REVISION_EFFECTIVE_DATE && index % 5 === 0;
    const templateId = templateIdByCountry.get(profile.country)!;
    const employeeStructures: SeedSalaryStructureRow[] = [];
    const componentsByStructureId = new Map<string, SeedSalaryStructureComponentRow[]>();

    const initialStructureKey = index * 2;
    const initialStructureId = deterministicUuid(UUID_TAG.salaryStructure, initialStructureKey);
    const initialStructure: SeedSalaryStructureRow = {
      id: initialStructureId,
      employeeId,
      employmentPeriodId: periodId,
      sourceTemplateId: templateId,
      currencyCode: profile.currencyCode,
      effectiveFrom: joiningDate,
      effectiveTo: hasRevision ? dayBeforeIsoDate(REVISION_EFFECTIVE_DATE) : endDate,
      status: "ACTIVE",
    };
    const initialComponents = buildStructureComponents(
      initialStructureId,
      initialStructureKey,
      salaryComponents,
      buildComponentValueMap(profile, baseScale, employmentType),
    );
    employeeStructures.push(initialStructure);
    salaryStructures.push(initialStructure);
    salaryStructureComponents.push(...initialComponents);
    componentsByStructureId.set(initialStructureId, initialComponents);

    if (hasRevision) {
      const revisedStructureKey = index * 2 + 1;
      const revisedStructureId = deterministicUuid(UUID_TAG.salaryStructure, revisedStructureKey);
      const revisedStructure: SeedSalaryStructureRow = {
        id: revisedStructureId,
        employeeId,
        employmentPeriodId: periodId,
        sourceTemplateId: templateId,
        currencyCode: profile.currencyCode,
        effectiveFrom: REVISION_EFFECTIVE_DATE,
        effectiveTo: endDate,
        status: "ACTIVE",
      };
      const revisedComponents = buildStructureComponents(
        revisedStructureId,
        revisedStructureKey,
        salaryComponents,
        buildComponentValueMap(profile, baseScale * 1.1, employmentType),
      );
      employeeStructures.push(revisedStructure);
      salaryStructures.push(revisedStructure);
      salaryStructureComponents.push(...revisedComponents);
      componentsByStructureId.set(revisedStructureId, revisedComponents);
    }

    for (let periodIndex = 0; periodIndex < PAYROLL_PERIODS.length; periodIndex += 1) {
      const period = PAYROLL_PERIODS[periodIndex]!;
      const { periodStart, periodEnd, calendarDaysInMonth } = getPeriodBounds(
        period.year,
        period.month,
      );
      const eligibleDays = calculateEligibleDays(periodStart, periodEnd, joiningDate, endDate);
      if (eligibleDays <= 0) {
        continue;
      }

      const activeStructure = selectActiveStructureForPeriod(
        employeeStructures,
        periodStart,
        periodEnd,
      );
      if (!activeStructure) {
        continue;
      }

      let unpaidLeaveDays = "0";
      if (!isInactive && eligibleDays >= 20 && (index + period.month) % 25 === 0) {
        const isHalfOnly = index % 2 === 0;
        const leaveDayFirst = `${period.year}-${String(period.month).padStart(2, "0")}-12`;
        unpaidLeaveEntries.push({
          id: deterministicUuid(UUID_TAG.unpaidLeaveEntry, index, periodIndex * 2),
          employeeId,
          leaveDate: leaveDayFirst,
          periodYear: period.year,
          periodMonth: period.month,
          leavePortion: isHalfOnly ? "0.5" : "1.0",
          reason: "Personal unpaid leave",
        });
        if (!isHalfOnly) {
          const leaveDaySecond = `${period.year}-${String(period.month).padStart(2, "0")}-13`;
          unpaidLeaveEntries.push({
            id: deterministicUuid(UUID_TAG.unpaidLeaveEntry, index, periodIndex * 2 + 1),
            employeeId,
            leaveDate: leaveDaySecond,
            periodYear: period.year,
            periodMonth: period.month,
            leavePortion: "0.5",
            reason: "Personal unpaid leave",
          });
          unpaidLeaveDays = "1.5";
        } else {
          unpaidLeaveDays = "0.5";
        }
        unpaidLeaveRecords.push({
          id: deterministicUuid(UUID_TAG.unpaidLeaveRecord, index, periodIndex),
          employeeId,
          periodYear: period.year,
          periodMonth: period.month,
          unpaidDays: unpaidLeaveDays,
          reason: "Personal unpaid leave",
        });
      }

      const structureComponents = componentsByStructureId.get(activeStructure.id)!;
      const fxRate =
        profile.currencyCode === "USD"
          ? { id: null, ratePerUsd: "1" }
          : (() => {
              const row = fxRateByCurrency.get(profile.currencyCode)!;
              return { id: row.id, ratePerUsd: row.ratePerUsd };
            })();

      const calculated = calculateMonthlyPayroll({
        periodYear: period.year,
        periodMonth: period.month,
        currencyCode: profile.currencyCode,
        currencyPrecision: profile.decimalPrecision,
        eligibleDays,
        unpaidLeaveDays,
        calendarDaysInMonth,
        components: structureComponents.map((component) => ({
          code: component.componentCode,
          name: component.componentName,
          category: component.category,
          calculationType: component.calculationType,
          percentageBasis: component.percentageBasis,
          isProratable: component.isProratable,
          value: component.value,
          sortOrder: component.sortOrder,
        })),
        applicableFxRate: fxRate,
      });

      const paydayDate = computePaydayDate(period.year, period.month, period.paydayDay);
      const calculatedAt = `${paydayDate}T09:00:00.000Z`;
      const finalizedAt = `${paydayDate}T12:00:00.000Z`;
      const payrollRecordKey = index * PAYROLL_PERIODS.length + periodIndex;
      const payrollRecordId = deterministicUuid(UUID_TAG.payrollRecord, payrollRecordKey);

      payrollRecords.push({
        id: payrollRecordId,
        employeeId,
        employmentPeriodId: periodId,
        salaryStructureId: activeStructure.id,
        fxRateId: calculated.fxRateId,
        periodYear: period.year,
        periodMonth: period.month,
        paydayDay: period.paydayDay,
        paydayDate,
        status: "FINALIZED",
        employeeCodeSnapshot: employee.employeeCode,
        employeeNameSnapshot: employee.fullName,
        countrySnapshot: employee.country,
        departmentSnapshot: employee.department,
        jobTitleSnapshot: employee.jobTitle,
        employmentTypeSnapshot: employee.employmentType,
        eligibleDays: calculated.eligibleDays,
        unpaidLeaveDays: calculated.unpaidLeaveDays,
        paidDays: calculated.paidDays,
        calendarDaysInMonth: calculated.calendarDaysInMonth,
        currencyCode: calculated.currencyCode,
        appliedFxRate: calculated.appliedFxRate,
        grossAmount: calculated.grossAmount,
        deductionsAmount: calculated.deductionsAmount,
        netAmount: calculated.netAmount,
        employerContributionsAmount: calculated.employerContributionsAmount,
        ctcAmount: calculated.ctcAmount,
        grossUsd: calculated.grossUsd,
        deductionsUsd: calculated.deductionsUsd,
        netUsd: calculated.netUsd,
        employerContributionsUsd: calculated.employerContributionsUsd,
        ctcUsd: calculated.ctcUsd,
        calculatedAt,
        finalizedAt,
      });

      for (let componentOrder = 0; componentOrder < calculated.components.length; componentOrder += 1) {
        const component = calculated.components[componentOrder]!;
        payrollRecordComponents.push({
          id: deterministicUuid(
            UUID_TAG.payrollRecordComponent,
            payrollRecordKey,
            componentOrder,
          ),
          payrollRecordId,
          componentCode: component.componentCode,
          componentName: component.componentName,
          category: component.category,
          calculationType: component.calculationType,
          percentageBasis: component.percentageBasis,
          isProratable: component.isProratable,
          configuredValue: component.configuredValue,
          baseAmount: component.baseAmount,
          calculatedAmount: component.calculatedAmount,
          calculatedAmountUsd: component.calculatedAmountUsd,
          sortOrder: component.sortOrder,
        });
      }
    }
  }

  return {
    currencies,
    fxRates,
    salaryComponents,
    salaryTemplates,
    salaryTemplateComponents,
    employees,
    employmentPeriods,
    salaryStructures,
    salaryStructureComponents,
    unpaidLeaveRecords,
    unpaidLeaveEntries,
    payrollRecords,
    payrollRecordComponents,
  };
}
