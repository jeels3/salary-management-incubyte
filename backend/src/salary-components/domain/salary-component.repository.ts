import type {
  Currency,
  NormalizedSalaryComponentData,
  SalaryComponent,
  SalaryComponentListQuery,
} from "./salary-component.types.js";

export interface SalaryComponentRepository {
  listCurrencies(includeInactive?: boolean): Promise<Currency[]>;
  findActiveCurrency(code: string): Promise<Currency | null>;
  create(data: NormalizedSalaryComponentData): Promise<SalaryComponent>;
  findById(id: string): Promise<SalaryComponent | null>;
  update(id: string, data: NormalizedSalaryComponentData): Promise<SalaryComponent | null>;
  list(query: SalaryComponentListQuery): Promise<SalaryComponent[]>;
}
