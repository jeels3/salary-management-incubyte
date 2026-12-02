import type {
  CreateEmployeeInput,
  Employee,
  EmployeeListQuery,
  PaginatedEmployees,
  UpdateEmployeeInput,
} from "./employee.types.js";

export interface EmployeeRepository {
  create(input: CreateEmployeeInput): Promise<Employee>;
  findById(id: string): Promise<Employee | null>;
  update(id: string, input: UpdateEmployeeInput): Promise<Employee | null>;
  deactivate(id: string, lastWorkingDate: string): Promise<Employee | null>;
  reactivate(id: string, joiningDate: string): Promise<Employee | null>;
  list(query: EmployeeListQuery): Promise<PaginatedEmployees>;
}
