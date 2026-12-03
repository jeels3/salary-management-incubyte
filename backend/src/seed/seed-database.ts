import { hashPassword } from "../auth/services/password-hasher.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import {
  DEFAULT_SYNTHETIC_EMPLOYEE_COUNT,
  generateSyntheticDataset,
  SUPPORTED_CURRENCIES,
} from "./synthetic-data.js";

export { SUPPORTED_CURRENCIES };

type SeedDatabaseClient = PrismaClient | Prisma.TransactionClient;

export interface SeedDatabaseOptions {
  employeeCount?: number;
  hrUser?: {
    email: string;
    password: string;
  };
}

export interface SeedDatabaseResult {
  seeded: boolean;
  employeeCount: number;
  payrollRecordCount: number;
}

const SEED_ADVISORY_LOCK_KEY = 74829103;
const STANDARD_BATCH_SIZE = 2000;
const PAYROLL_RECORD_BATCH_SIZE = 1000;

function toUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function hasTransactionSupport(database: SeedDatabaseClient): database is PrismaClient {
  return "$transaction" in database && typeof database.$transaction === "function";
}

async function runInsideTransaction<T>(
  database: SeedDatabaseClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (hasTransactionSupport(database)) {
    return database.$transaction(work, { maxWait: 30_000, timeout: 120_000 });
  }
  return work(database);
}

async function insertInBatches<T>(
  items: readonly T[],
  batchSize: number,
  insertBatch: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batch = items.slice(offset, offset + batchSize);
    await insertBatch(batch);
  }
}

export async function seedCurrencies(database: Pick<PrismaClient, "currency">): Promise<void> {
  for (const currency of SUPPORTED_CURRENCIES) {
    await database.currency.upsert({
      where: { code: currency.code },
      update: {
        name: currency.name,
        decimalPrecision: currency.decimalPrecision,
        isActive: currency.isActive,
      },
      create: currency,
    });
  }
}

async function seedOptionalHrUser(
  tx: Prisma.TransactionClient,
  hrUser?: { email: string; password: string },
): Promise<void> {
  const email = hrUser?.email ?? process.env.SEED_HR_EMAIL?.trim();
  const password = hrUser?.password ?? process.env.SEED_HR_PASSWORD;
  if (!email || !password) {
    return;
  }
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await hashPassword(password);
  await tx.hrUser.createMany({
    data: [{ email: normalizedEmail, passwordHash }],
    skipDuplicates: true,
  });
}

async function performSeed(
  tx: Prisma.TransactionClient,
  options: SeedDatabaseOptions,
  skipIfAnyEmployeeExists: boolean,
): Promise<SeedDatabaseResult> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SEED_ADVISORY_LOCK_KEY})`;

  const targetCount = options.employeeCount ?? DEFAULT_SYNTHETIC_EMPLOYEE_COUNT;
  if (skipIfAnyEmployeeExists) {
    const anyEmployeeCount = await tx.employee.count();
    if (anyEmployeeCount > 0) {
      return {
        seeded: false,
        employeeCount: anyEmployeeCount,
        payrollRecordCount: await tx.payrollRecord.count(),
      };
    }
  }

  const existingSyntheticCount = await tx.employee.count({
    where: { employeeCode: { startsWith: "ACME-" } },
  });
  if (existingSyntheticCount >= targetCount) {
    return {
      seeded: false,
      employeeCount: await tx.employee.count(),
      payrollRecordCount: await tx.payrollRecord.count(),
    };
  }

  const dataset = generateSyntheticDataset({ employeeCount: targetCount });

  await seedCurrencies(tx);
  await seedOptionalHrUser(tx, options.hrUser);

  await tx.fxRate.createMany({
    data: dataset.fxRates.map((rate) => ({
      id: rate.id,
      currencyCode: rate.currencyCode,
      ratePerUsd: rate.ratePerUsd,
      effectiveDate: toUtcDate(rate.effectiveDate),
    })),
    skipDuplicates: true,
  });

  const existingRates = await tx.fxRate.findMany({
    select: { id: true, currencyCode: true, effectiveDate: true },
  });
  const fxRateIdRemap = new Map<string, string>();
  for (const planned of dataset.fxRates) {
    const matched = existingRates.find(
      (row) =>
        row.currencyCode === planned.currencyCode &&
        row.effectiveDate.toISOString().slice(0, 10) === planned.effectiveDate,
    );
    fxRateIdRemap.set(planned.id, matched ? matched.id : planned.id);
  }

  await tx.salaryComponent.createMany({
    data: dataset.salaryComponents.map((component) => ({
      id: component.id,
      code: component.code,
      name: component.name,
      description: component.description,
      category: component.category,
      calculationType: component.calculationType,
      percentageBasis: component.percentageBasis,
      defaultValue: component.defaultValue,
      defaultCurrencyCode: component.defaultCurrencyCode,
      isProratable: component.isProratable,
      isActive: component.isActive,
    })),
    skipDuplicates: true,
  });

  const existingComponents = await tx.salaryComponent.findMany({
    select: { id: true, code: true },
  });
  const componentIdByCode = new Map(
    existingComponents.map((component) => [component.code.toUpperCase(), component.id]),
  );
  const componentIdRemap = new Map<string, string>();
  for (const planned of dataset.salaryComponents) {
    componentIdRemap.set(planned.id, componentIdByCode.get(planned.code.toUpperCase()) ?? planned.id);
  }

  await tx.salaryTemplate.createMany({
    data: dataset.salaryTemplates.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      currencyCode: template.currencyCode,
      isActive: template.isActive,
    })),
    skipDuplicates: true,
  });

  const existingTemplates = await tx.salaryTemplate.findMany({
    select: { id: true, name: true },
  });
  const templateIdByName = new Map(
    existingTemplates.map((template) => [template.name.toLowerCase(), template.id]),
  );
  const templateIdRemap = new Map<string, string>();
  for (const planned of dataset.salaryTemplates) {
    templateIdRemap.set(planned.id, templateIdByName.get(planned.name.toLowerCase()) ?? planned.id);
  }

  await tx.salaryTemplateComponent.createMany({
    data: dataset.salaryTemplateComponents.map((item) => ({
      id: item.id,
      templateId: templateIdRemap.get(item.templateId) ?? item.templateId,
      componentId: componentIdRemap.get(item.componentId) ?? item.componentId,
      value: item.value,
      sortOrder: item.sortOrder,
    })),
    skipDuplicates: true,
  });

  await insertInBatches(dataset.employees, STANDARD_BATCH_SIZE, (batch) =>
    tx.employee.createMany({ data: batch, skipDuplicates: true }),
  );

  await insertInBatches(dataset.employmentPeriods, STANDARD_BATCH_SIZE, (batch) =>
    tx.employmentPeriod.createMany({
      data: batch.map((period) => ({
        id: period.id,
        employeeId: period.employeeId,
        startDate: toUtcDate(period.startDate),
        endDate: period.endDate ? toUtcDate(period.endDate) : null,
      })),
      skipDuplicates: true,
    }),
  );

  await insertInBatches(dataset.salaryStructures, STANDARD_BATCH_SIZE, (batch) =>
    tx.salaryStructure.createMany({
      data: batch.map((structure) => ({
        id: structure.id,
        employeeId: structure.employeeId,
        employmentPeriodId: structure.employmentPeriodId,
        sourceTemplateId: templateIdRemap.get(structure.sourceTemplateId) ?? structure.sourceTemplateId,
        currencyCode: structure.currencyCode,
        effectiveFrom: toUtcDate(structure.effectiveFrom),
        effectiveTo: structure.effectiveTo ? toUtcDate(structure.effectiveTo) : null,
        status: structure.status,
      })),
      skipDuplicates: true,
    }),
  );

  await insertInBatches(dataset.salaryStructureComponents, STANDARD_BATCH_SIZE, (batch) =>
    tx.salaryStructureComponent.createMany({
      data: batch.map((item) => ({
        id: item.id,
        salaryStructureId: item.salaryStructureId,
        componentId: componentIdRemap.get(item.componentId) ?? item.componentId,
        componentCode: item.componentCode,
        componentName: item.componentName,
        category: item.category,
        calculationType: item.calculationType,
        percentageBasis: item.percentageBasis,
        isProratable: item.isProratable,
        value: item.value,
        sortOrder: item.sortOrder,
      })),
      skipDuplicates: true,
    }),
  );

  await insertInBatches(dataset.unpaidLeaveRecords, PAYROLL_RECORD_BATCH_SIZE, (batch) =>
    tx.unpaidLeaveRecord.createMany({ data: batch, skipDuplicates: true }),
  );

  await insertInBatches(dataset.unpaidLeaveEntries, PAYROLL_RECORD_BATCH_SIZE, (batch) =>
    tx.unpaidLeaveEntry.createMany({
      data: batch.map((entry) => ({
        id: entry.id,
        employeeId: entry.employeeId,
        leaveDate: toUtcDate(entry.leaveDate),
        periodYear: entry.periodYear,
        periodMonth: entry.periodMonth,
        leavePortion: entry.leavePortion,
        reason: entry.reason,
      })),
      skipDuplicates: true,
    }),
  );

  await insertInBatches(dataset.payrollRecords, PAYROLL_RECORD_BATCH_SIZE, (batch) =>
    tx.payrollRecord.createMany({
      data: batch.map((record) => ({
        id: record.id,
        employeeId: record.employeeId,
        employmentPeriodId: record.employmentPeriodId,
        salaryStructureId: record.salaryStructureId,
        fxRateId: record.fxRateId ? (fxRateIdRemap.get(record.fxRateId) ?? record.fxRateId) : null,
        periodYear: record.periodYear,
        periodMonth: record.periodMonth,
        paydayDay: record.paydayDay,
        paydayDate: toUtcDate(record.paydayDate),
        status: record.status,
        employeeCodeSnapshot: record.employeeCodeSnapshot,
        employeeNameSnapshot: record.employeeNameSnapshot,
        countrySnapshot: record.countrySnapshot,
        departmentSnapshot: record.departmentSnapshot,
        jobTitleSnapshot: record.jobTitleSnapshot,
        employmentTypeSnapshot: record.employmentTypeSnapshot,
        eligibleDays: record.eligibleDays,
        unpaidLeaveDays: record.unpaidLeaveDays,
        paidDays: record.paidDays,
        calendarDaysInMonth: record.calendarDaysInMonth,
        currencyCode: record.currencyCode,
        appliedFxRate: record.appliedFxRate,
        grossAmount: record.grossAmount,
        deductionsAmount: record.deductionsAmount,
        netAmount: record.netAmount,
        employerContributionsAmount: record.employerContributionsAmount,
        ctcAmount: record.ctcAmount,
        grossUsd: record.grossUsd,
        deductionsUsd: record.deductionsUsd,
        netUsd: record.netUsd,
        employerContributionsUsd: record.employerContributionsUsd,
        ctcUsd: record.ctcUsd,
        calculatedAt: new Date(record.calculatedAt),
        finalizedAt: new Date(record.finalizedAt),
      })),
      skipDuplicates: true,
    }),
  );

  await insertInBatches(dataset.payrollRecordComponents, STANDARD_BATCH_SIZE, (batch) =>
    tx.payrollRecordComponent.createMany({
      data: batch,
      skipDuplicates: true,
    }),
  );

  return {
    seeded: true,
    employeeCount: await tx.employee.count(),
    payrollRecordCount: await tx.payrollRecord.count(),
  };
}

export async function seedDatabase(
  database: SeedDatabaseClient,
  options: SeedDatabaseOptions = {},
): Promise<SeedDatabaseResult> {
  return runInsideTransaction(database, (tx) => performSeed(tx, options, false));
}

export async function seedIfEmpty(
  database: SeedDatabaseClient,
  options: SeedDatabaseOptions = {},
): Promise<SeedDatabaseResult> {
  return runInsideTransaction(database, (tx) => performSeed(tx, options, true));
}
