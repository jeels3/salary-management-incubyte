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
