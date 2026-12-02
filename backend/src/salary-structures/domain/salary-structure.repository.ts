import type { Employee } from "../../employees/domain/employee.types.js";
import type { Currency, SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import type { SalaryTemplate } from "../../salary-templates/domain/salary-template.types.js";
import type {
  CreateSalaryStructureData,
  FinalizedPayrollPeriod,
  ListSalaryStructuresQuery,
  ReplaceSalaryStructureData,
  SalaryStructure,
} from "./salary-structure.types.js";

export interface SalaryStructureRepository {
  findEmployeeById(employeeId: string): Promise<Employee | null>;
  findActiveCurrency(code: string): Promise<Currency | null>;
  findTemplateById(templateId: string): Promise<SalaryTemplate | null>;
  findComponentsByIds(ids: string[]): Promise<SalaryComponent[]>;
  findFinalizedPayrollPeriods(employeeId: string): Promise<FinalizedPayrollPeriod[]>;
  listByEmployee(employeeId: string, query: ListSalaryStructuresQuery): Promise<SalaryStructure[]>;
  findApplicableAsOf(employeeId: string, asOfDate: string): Promise<SalaryStructure | null>;
  findById(id: string): Promise<SalaryStructure | null>;
  createRevision(data: CreateSalaryStructureData): Promise<SalaryStructure>;
  replaceRevision(data: ReplaceSalaryStructureData): Promise<SalaryStructure | null>;
}
