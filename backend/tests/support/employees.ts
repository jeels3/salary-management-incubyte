import { EmployeeService } from "../../src/employees/application/employee.service.js";
import { EmployeeError } from "../../src/employees/domain/employee.errors.js";
import type { EmployeeRepository } from "../../src/employees/domain/employee.repository.js";
import type {
  CreateEmployeeInput,
  Employee,
  EmployeeListQuery,
  PaginatedEmployees,
  UpdateEmployeeInput,
} from "../../src/employees/domain/employee.types.js";
import { assertCanDeactivate, assertCanReactivate } from "../../src/employees/domain/employee.validation.js";

export class InMemoryEmployeeRepository implements EmployeeRepository {
  private readonly employees: Employee[] = [];
  private sequence = 0;

  async create(input: CreateEmployeeInput): Promise<Employee> {
    if (this.employees.some((e) => e.employeeCode.toUpperCase() === input.employeeCode.toUpperCase())) {
      throw new EmployeeError("EMPLOYEE_CODE_ALREADY_EXISTS", "Employee code already exists");
    }
    if (this.employees.some((e) => e.email.toLowerCase() === input.email.toLowerCase())) {
      throw new EmployeeError("EMPLOYEE_EMAIL_ALREADY_EXISTS", "Employee email already exists");
    }
    this.sequence += 1;
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence)).toISOString();
    const employee: Employee = {
      id: `00000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      employeeCode: input.employeeCode,
      email: input.email,
      fullName: input.fullName,
      country: input.country,
      department: input.department,
      jobTitle: input.jobTitle,
      employmentType: input.employmentType,
      status: "ACTIVE",
      joiningDate: input.joiningDate,
      lastWorkingDate: null,
      employmentPeriods: [
        {
          id: `10000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
          startDate: input.joiningDate,
          endDate: null,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.employees.push(employee);
    return structuredClone(employee);
  }

  async findById(id: string): Promise<Employee | null> {
    const found = this.employees.find((e) => e.id === id);
    return found ? structuredClone(found) : null;
  }

  async update(id: string, input: UpdateEmployeeInput): Promise<Employee | null> {
    const existing = this.employees.find((e) => e.id === id);
    if (!existing) {
      return null;
    }
    if (
      input.employeeCode !== undefined &&
      this.employees.some((e) => e.id !== id && e.employeeCode.toUpperCase() === input.employeeCode?.toUpperCase())
    ) {
      throw new EmployeeError("EMPLOYEE_CODE_ALREADY_EXISTS", "Employee code already exists");
    }
    if (
      input.email !== undefined &&
      this.employees.some((e) => e.id !== id && e.email.toLowerCase() === input.email?.toLowerCase())
    ) {
      throw new EmployeeError("EMPLOYEE_EMAIL_ALREADY_EXISTS", "Employee email already exists");
    }
    Object.assign(existing, input, {
      updatedAt: new Date(Date.UTC(2026, 0, 2)).toISOString(),
    });
    return structuredClone(existing);
  }

  async deactivate(id: string, lastWorkingDate: string): Promise<Employee | null> {
    const existing = this.employees.find((e) => e.id === id);
    if (!existing) {
      return null;
    }
    const openPeriodId = assertCanDeactivate(existing, lastWorkingDate);
    const period = existing.employmentPeriods.find((p) => p.id === openPeriodId);
    if (period) {
      period.endDate = lastWorkingDate;
    }
    existing.status = "INACTIVE";
    existing.lastWorkingDate = lastWorkingDate;
    existing.updatedAt = new Date(Date.UTC(2026, 0, 3)).toISOString();
    return structuredClone(existing);
  }

  async reactivate(id: string, joiningDate: string): Promise<Employee | null> {
    const existing = this.employees.find((e) => e.id === id);
    if (!existing) {
      return null;
    }
    assertCanReactivate(existing, joiningDate);
    this.sequence += 1;
    existing.employmentPeriods.push({
      id: `10000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      startDate: joiningDate,
      endDate: null,
    });
    existing.status = "ACTIVE";
    existing.joiningDate = joiningDate;
    existing.lastWorkingDate = null;
    existing.updatedAt = new Date(Date.UTC(2026, 0, 4)).toISOString();
    return structuredClone(existing);
  }

  async list(query: EmployeeListQuery): Promise<PaginatedEmployees> {
    let filtered = this.employees.slice();
    if (query.country !== undefined) {
      const country = query.country.toLowerCase();
      filtered = filtered.filter((e) => e.country.toLowerCase() === country);
    }
    if (query.department !== undefined) {
      const department = query.department.toLowerCase();
      filtered = filtered.filter((e) => e.department.toLowerCase() === department);
    }
    if (query.employmentType !== undefined) {
      filtered = filtered.filter((e) => e.employmentType === query.employmentType);
    }
    if (query.status !== undefined) {
      filtered = filtered.filter((e) => e.status === query.status);
    }
    if (query.search !== undefined) {
      const term = query.search.toLowerCase();
      filtered = filtered.filter(
        (e) => e.fullName.toLowerCase().includes(term) || e.employeeCode.toLowerCase().includes(term),
      );
    }

    const direction = query.sortOrder === "asc" ? 1 : -1;
    filtered.sort((left, right) => {
      const a = left[query.sortBy];
      const b = right[query.sortBy];
      if (a < b) return -1 * direction;
      if (a > b) return 1 * direction;
      return left.id.localeCompare(right.id);
    });

    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      items: filtered.slice(start, start + query.pageSize).map((item) => structuredClone(item)),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.pageSize),
      },
    };
  }
}

export function createTestEmployeeService() {
  const repository = new InMemoryEmployeeRepository();
  return { repository, service: new EmployeeService(repository) };
}
