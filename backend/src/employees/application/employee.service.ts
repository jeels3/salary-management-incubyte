import { EmployeeError } from "../domain/employee.errors.js";
import type { EmployeeRepository } from "../domain/employee.repository.js";
import type {
  CreateEmployeeInput,
  Employee,
  EmployeeListQuery,
  PaginatedEmployees,
  UpdateEmployeeInput,
} from "../domain/employee.types.js";
import {
  parseIsoCalendarDate,
  validateCreateEmployeeInput,
  validateUpdateEmployeeInput,
} from "../domain/employee.validation.js";

export class EmployeeService {
  constructor(private readonly repository: EmployeeRepository) {}

  async createEmployee(input: CreateEmployeeInput): Promise<Employee> {
    const normalized = validateCreateEmployeeInput(input);
    return this.repository.create(normalized);
  }

  async getEmployeeById(id: string): Promise<Employee> {
    const employee = await this.repository.findById(id);
    if (!employee) {
      throw new EmployeeError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    return employee;
  }

  async updateEmployee(id: string, input: UpdateEmployeeInput): Promise<Employee> {
    const normalized = validateUpdateEmployeeInput(input);
    const updated = await this.repository.update(id, normalized);
    if (!updated) {
      throw new EmployeeError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    return updated;
  }

  async deactivateEmployee(id: string, lastWorkingDateInput: string): Promise<Employee> {
    const lastWorkingDate = parseIsoCalendarDate(lastWorkingDateInput, "lastWorkingDate");
    const updated = await this.repository.deactivate(id, lastWorkingDate);
    if (!updated) {
      throw new EmployeeError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    return updated;
  }

  async reactivateEmployee(id: string, joiningDateInput: string): Promise<Employee> {
    const joiningDate = parseIsoCalendarDate(joiningDateInput, "joiningDate");
    const updated = await this.repository.reactivate(id, joiningDate);
    if (!updated) {
      throw new EmployeeError("EMPLOYEE_NOT_FOUND", "Employee not found");
    }
    return updated;
  }

  async listEmployees(query: EmployeeListQuery): Promise<PaginatedEmployees> {
    return this.repository.list(query);
  }
}
