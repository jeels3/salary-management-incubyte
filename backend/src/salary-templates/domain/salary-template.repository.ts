import type { Currency, SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import type {
  NormalizedSalaryTemplateData,
  SalaryTemplate,
  SalaryTemplateListQuery,
} from "./salary-template.types.js";

export interface SalaryTemplateRepository {
  findActiveCurrency(code: string): Promise<Currency | null>;
  findComponentsByIds(ids: string[]): Promise<SalaryComponent[]>;
  create(data: NormalizedSalaryTemplateData): Promise<SalaryTemplate>;
  findById(id: string): Promise<SalaryTemplate | null>;
  update(id: string, data: NormalizedSalaryTemplateData): Promise<SalaryTemplate | null>;
  list(query: SalaryTemplateListQuery): Promise<SalaryTemplate[]>;
}
