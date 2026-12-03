import { parseDecimalFraction, type DecimalFraction } from "../../salary-calculation/domain/decimal.js";
import { PayrollError } from "./payroll.errors.js";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDateToUtcDay(value: string): number {
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) {
    throw new PayrollError("INVALID_PAYROLL_PERIOD", `Invalid ISO date: ${value}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  return Math.floor(ms / MS_PER_DAY);
}

export function parseStrictCalendarIsoDate(value: string): {
  isoDate: string;
  year: number;
  month: number;
  day: number;
  utcDay: number;
} {
  const trimmed = value.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", `Invalid calendar date: ${value}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", `Invalid calendar date: ${value}`);
  }
  return {
    isoDate: trimmed,
    year,
    month,
    day,
    utcDay: Math.floor(date.getTime() / MS_PER_DAY),
  };
}

function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new PayrollError("INVALID_PAYROLL_PERIOD", `Invalid payroll year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new PayrollError("INVALID_PAYROLL_PERIOD", `Invalid payroll month: ${month}`);
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getPeriodBounds(
  year: number,
  month: number,
): { periodStart: string; periodEnd: string; calendarDaysInMonth: number } {
  const calendarDaysInMonth = getDaysInMonth(year, month);
  return {
    periodStart: formatDateParts(year, month, 1),
    periodEnd: formatDateParts(year, month, calendarDaysInMonth),
    calendarDaysInMonth,
  };
}

export function computePaydayDate(year: number, month: number, paydayDay: number): string {
  getDaysInMonth(year, month);
  if (!Number.isInteger(paydayDay) || paydayDay < 1 || paydayDay > 28) {
    throw new PayrollError("INVALID_PAYDAY", "Payday must be an integer between 1 and 28");
  }
  const paydayYear = month === 12 ? year + 1 : year;
  const paydayMonth = month === 12 ? 1 : month + 1;
  return formatDateParts(paydayYear, paydayMonth, paydayDay);
}

export function calculateEligibleDays(
  periodStart: string,
  periodEnd: string,
  employmentStart: string,
  employmentEnd: string | null,
): number {
  const pStart = parseIsoDateToUtcDay(periodStart);
  const pEnd = parseIsoDateToUtcDay(periodEnd);
  const eStart = parseIsoDateToUtcDay(employmentStart);
  const eEnd = employmentEnd ? parseIsoDateToUtcDay(employmentEnd) : pEnd;

  const effectiveStart = Math.max(pStart, eStart);
  const effectiveEnd = Math.min(pEnd, eEnd);
  if (effectiveEnd < effectiveStart) {
    return 0;
  }
  return effectiveEnd - effectiveStart + 1;
}

export function formatHalfDayUnits(halfDayUnits: bigint): string {
  const whole = halfDayUnits / 2n;
  const remainder = halfDayUnits % 2n;
  return remainder === 0n ? whole.toString() : `${whole}.5`;
}

export function parseUnpaidLeaveHalfDayUnits(value: string | number): bigint {
  let fraction: DecimalFraction;
  try {
    fraction = parseDecimalFraction(value);
  } catch {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", "Unpaid leave days must be a valid number in 0.5-day increments");
  }
  const doubledNumerator = fraction.numerator * 2n;
  if (fraction.numerator < 0n || doubledNumerator % fraction.denominator !== 0n) {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", "Unpaid leave days must be non-negative and in 0.5-day increments");
  }
  return doubledNumerator / fraction.denominator;
}

export function computePaidDays(
  eligibleDays: number,
  unpaidLeaveDays: string | number,
): {
  unpaidLeaveDays: string;
  paidDays: string;
  paidHalfDayUnits: bigint;
  paidDayFraction: DecimalFraction;
} {
  if (!Number.isInteger(eligibleDays) || eligibleDays <= 0) {
    throw new PayrollError("EMPLOYEE_NOT_ELIGIBLE", "Employee has no eligible days in payroll period");
  }
  const unpaidHalfDayUnits = parseUnpaidLeaveHalfDayUnits(unpaidLeaveDays);
  const eligibleHalfDayUnits = BigInt(eligibleDays) * 2n;
  if (unpaidHalfDayUnits > eligibleHalfDayUnits) {
    throw new PayrollError(
      "INVALID_UNPAID_LEAVE_DAYS",
      "Unpaid leave days cannot exceed eligible days in the payroll period",
    );
  }
  const paidHalfDayUnits = eligibleHalfDayUnits - unpaidHalfDayUnits;
  return {
    unpaidLeaveDays: formatHalfDayUnits(unpaidHalfDayUnits),
    paidDays: formatHalfDayUnits(paidHalfDayUnits),
    paidHalfDayUnits,
    paidDayFraction: {
      numerator: paidHalfDayUnits,
      denominator: 2n,
    },
  };
}

export function parseLeavePortionHalfDayUnits(value: string | number): bigint {
  const units = parseUnpaidLeaveHalfDayUnits(value);
  if (units !== 1n && units !== 2n) {
    throw new PayrollError(
      "INVALID_UNPAID_LEAVE_DAYS",
      "Leave portion for a single date must be 0.5 (half day) or 1 (full day)",
    );
  }
  return units;
}

export function expandLeaveDateRange(startDate: string, endDate: string): string[] {
  const start = parseStrictCalendarIsoDate(startDate);
  const end = parseStrictCalendarIsoDate(endDate);
  if (end.utcDay < start.utcDay) {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", "Leave end date cannot precede start date");
  }
  if (end.utcDay - start.utcDay + 1 > 366) {
    throw new PayrollError("INVALID_UNPAID_LEAVE_DAYS", "Leave date range cannot exceed 366 days");
  }
  const dates: string[] = [];
  for (let dayIndex = start.utcDay; dayIndex <= end.utcDay; dayIndex += 1) {
    const date = new Date(dayIndex * MS_PER_DAY);
    dates.push(
      formatDateParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()),
    );
  }
  return dates;
}

export function isDateWithinEmploymentPeriod(
  leaveDate: string,
  employmentStart: string,
  employmentEnd: string | null,
): boolean {
  const target = parseStrictCalendarIsoDate(leaveDate).utcDay;
  const start = parseIsoDateToUtcDay(employmentStart);
  const end = employmentEnd ? parseIsoDateToUtcDay(employmentEnd) : null;
  return target >= start && (end === null || target <= end);
}
