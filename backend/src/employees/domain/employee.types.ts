export type EmploymentType = "FULL_TIME" | "PART_TIME" | "CONTRACT";

export type EmployeeStatus = "ACTIVE" | "INACTIVE";

export type EmployeeSortBy = "employeeCode" | "fullName" | "country" | "department" | "status" | "createdAt";

export type SortOrder = "asc" | "desc";

export interface EmploymentPeriod {
  id: string;
  startDate: string;
  endDate: string | null;
}

export interface Employee {
  id: string;
  employeeCode: string;
  email: string;
  fullName: string;
  country: string;
  department: string;
  jobTitle: string;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  joiningDate: string;
  lastWorkingDate: string | null;
  employmentPeriods: EmploymentPeriod[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateEmployeeInput {
  employeeCode: string;
  email: string;
  fullName: string;
  country: string;
  department: string;
  jobTitle: string;
  employmentType: EmploymentType;
  joiningDate: string;
}

export interface UpdateEmployeeInput {
  employeeCode?: string;
  email?: string;
  fullName?: string;
  country?: string;
  department?: string;
  jobTitle?: string;
  employmentType?: EmploymentType;
}

export interface EmployeeListQuery {
  search?: string;
  country?: string;
  department?: string;
  employmentType?: EmploymentType;
  status?: EmployeeStatus;
  sortBy: EmployeeSortBy;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

export interface PaginationMetadata {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedEmployees {
  items: Employee[];
  pagination: PaginationMetadata;
}

export type EmployeeErrorCode =
  | "INVALID_EMPLOYEE_DATA"
  | "EMPLOYEE_CODE_ALREADY_EXISTS"
  | "EMPLOYEE_EMAIL_ALREADY_EXISTS"
  | "EMPLOYEE_NOT_FOUND"
  | "EMPLOYEE_ALREADY_INACTIVE"
  | "EMPLOYEE_ALREADY_ACTIVE"
  | "INVALID_LAST_WORKING_DATE"
  | "INVALID_REACTIVATION_DATE";
