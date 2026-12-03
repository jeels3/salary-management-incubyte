import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { EmployeeError } from "../domain/employee.errors.js";
import type { EmployeeRepository } from "../domain/employee.repository.js";
import type {
  CreateEmployeeInput,
  Employee,
  EmployeeListQuery,
  EmploymentPeriod,
  PaginatedEmployees,
  UpdateEmployeeInput,
} from "../domain/employee.types.js";
import { assertCanDeactivate, assertCanReactivate } from "../domain/employee.validation.js";

type EmployeeDatabaseClient = Pick<PrismaClient, "employee" | "employmentPeriod" | "salaryStructure"> & {
  $transaction?: PrismaClient["$transaction"];
};

type EmployeeRecordWithPeriods = Prisma.EmployeeGetPayload<{
  include: { employmentPeriods: { orderBy: { startDate: "asc" } } };
}>;

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function mapEmployeeRecord(record: EmployeeRecordWithPeriods): Employee {
  const periods: EmploymentPeriod[] = record.employmentPeriods.map((period) => ({
    id: period.id,
    startDate: toIsoDate(period.startDate),
    endDate: period.endDate ? toIsoDate(period.endDate) : null,
  }));
  const latestPeriod = periods[periods.length - 1];
  return {
    id: record.id,
    employeeCode: record.employeeCode,
    email: record.email,
    fullName: record.fullName,
    country: record.country,
    department: record.department,
    jobTitle: record.jobTitle,
    employmentType: record.employmentType,
    status: record.status,
    joiningDate: latestPeriod ? latestPeriod.startDate : "",
    lastWorkingDate: latestPeriod ? latestPeriod.endDate : null,
    employmentPeriods: periods,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function mapUniqueError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const serialized = `${JSON.stringify(error.meta ?? {})} ${error.message}`.toLowerCase();
    if (serialized.includes("employee_code") || serialized.includes("uq_employees_code_ci")) {
      throw new EmployeeError("EMPLOYEE_CODE_ALREADY_EXISTS", "Employee code already exists");
    }
    if (serialized.includes("email") || serialized.includes("uq_employees_email_ci")) {
      throw new EmployeeError("EMPLOYEE_EMAIL_ALREADY_EXISTS", "Employee email already exists");
    }
  }
  throw error;
}

export class PrismaEmployeeRepository implements EmployeeRepository {
  constructor(private readonly database: EmployeeDatabaseClient) {}

  private async runInTransaction<T>(work: (client: EmployeeDatabaseClient) => Promise<T>): Promise<T> {
    if (this.database.$transaction) {
      return this.database.$transaction((tx) => work(tx));
    }
    return work(this.database);
  }

  private async assertUniqueFields(
    client: Pick<PrismaClient, "employee">,
    employeeCode?: string,
    email?: string,
    excludeId?: string,
  ): Promise<void> {
    if (employeeCode !== undefined) {
      const existingCode = await client.employee.findFirst({
        where: {
          employeeCode: { equals: employeeCode, mode: "insensitive" },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existingCode) {
        throw new EmployeeError("EMPLOYEE_CODE_ALREADY_EXISTS", "Employee code already exists");
      }
    }
    if (email !== undefined) {
      const existingEmail = await client.employee.findFirst({
        where: {
          email: { equals: email, mode: "insensitive" },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existingEmail) {
        throw new EmployeeError("EMPLOYEE_EMAIL_ALREADY_EXISTS", "Employee email already exists");
      }
    }
  }

  async create(input: CreateEmployeeInput): Promise<Employee> {
    await this.assertUniqueFields(this.database, input.employeeCode, input.email);
    try {
      const record = await this.database.employee.create({
        data: {
          employeeCode: input.employeeCode,
          email: input.email,
          fullName: input.fullName,
          country: input.country,
          department: input.department,
          jobTitle: input.jobTitle,
          employmentType: input.employmentType,
          status: "ACTIVE",
          employmentPeriods: {
            create: {
              startDate: toUtcDate(input.joiningDate),
            },
          },
        },
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      return mapEmployeeRecord(record);
    } catch (error) {
      mapUniqueError(error);
    }
  }

  async findById(id: string): Promise<Employee | null> {
    const record = await this.database.employee.findUnique({
      where: { id },
      include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
    });
    return record ? mapEmployeeRecord(record) : null;
  }

  async update(id: string, input: UpdateEmployeeInput): Promise<Employee | null> {
    await this.assertUniqueFields(this.database, input.employeeCode, input.email, id);
    try {
      const record = await this.database.employee.update({
        where: { id },
        data: input,
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      return mapEmployeeRecord(record);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return null;
      }
      mapUniqueError(error);
    }
  }

  async deactivate(id: string, lastWorkingDate: string): Promise<Employee | null> {
    return this.runInTransaction(async (client) => {
      const existing = await client.employee.findUnique({
        where: { id },
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      if (!existing) {
        return null;
      }
      const mapped = mapEmployeeRecord(existing);
      const openPeriodId = assertCanDeactivate(mapped, lastWorkingDate);
      const endDate = toUtcDate(lastWorkingDate);

      await client.employmentPeriod.update({
        where: { id: openPeriodId },
        data: { endDate },
      });

      await client.salaryStructure.updateMany({
        where: {
          employmentPeriodId: openPeriodId,
          status: "ACTIVE",
          effectiveFrom: { gt: endDate },
        },
        data: { status: "INVALIDATED" },
      });

      await client.salaryStructure.updateMany({
        where: {
          employmentPeriodId: openPeriodId,
          status: "ACTIVE",
          effectiveFrom: { lte: endDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: endDate } }],
        },
        data: { effectiveTo: endDate },
      });

      const updated = await client.employee.update({
        where: { id },
        data: { status: "INACTIVE" },
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      return mapEmployeeRecord(updated);
    });
  }

  async reactivate(id: string, joiningDate: string): Promise<Employee | null> {
    return this.runInTransaction(async (client) => {
      const existing = await client.employee.findUnique({
        where: { id },
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      if (!existing) {
        return null;
      }
      const mapped = mapEmployeeRecord(existing);
      assertCanReactivate(mapped, joiningDate);

      const updated = await client.employee.update({
        where: { id },
        data: {
          status: "ACTIVE",
          employmentPeriods: {
            create: { startDate: toUtcDate(joiningDate) },
          },
        },
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      });
      return mapEmployeeRecord(updated);
    });
  }

  async list(query: EmployeeListQuery): Promise<PaginatedEmployees> {
    const where: Prisma.EmployeeWhereInput = {};
    if (query.country !== undefined) {
      where.country = { equals: query.country, mode: "insensitive" };
    }
    if (query.department !== undefined) {
      where.department = { equals: query.department, mode: "insensitive" };
    }
    if (query.employmentType !== undefined) {
      where.employmentType = query.employmentType;
    }
    if (query.status !== undefined) {
      where.status = query.status;
    }
    if (query.search !== undefined) {
      where.OR = [
        { fullName: { contains: query.search, mode: "insensitive" } },
        { employeeCode: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const skip = (query.page - 1) * query.pageSize;
    const orderBy: Prisma.EmployeeOrderByWithRelationInput[] = [
      { [query.sortBy]: query.sortOrder },
      { id: "asc" },
    ];

    const [total, records] = await Promise.all([
      this.database.employee.count({ where }),
      this.database.employee.findMany({
        where,
        orderBy,
        skip,
        take: query.pageSize,
        include: { employmentPeriods: { orderBy: { startDate: "asc" } } },
      }),
    ]);

    return {
      items: records.map(mapEmployeeRecord),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.pageSize),
      },
    };
  }
}
