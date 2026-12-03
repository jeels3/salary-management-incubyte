import { compareFractions, parseDecimalFraction } from "../../salary-calculation/domain/decimal.js";
import type { SalaryComponent } from "../../salary-components/domain/salary-component.types.js";
import { SalaryTemplateError } from "./salary-template.errors.js";
import type {
  CreateSalaryTemplateInput,
  NormalizedSalaryTemplateData,
  NormalizedTemplateComponentData,
  SalaryTemplate,
  SalaryTemplateComponentInput,
  UpdateSalaryTemplateInput,
} from "./salary-template.types.js";

const ZERO = { numerator: 0n, denominator: 1n };

export function normalizeTemplateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed.length > 120) {
    throw new SalaryTemplateError("INVALID_TEMPLATE_DATA", "Template name is invalid");
  }
  return trimmed;
}

export function normalizeTemplateDescription(description: string | null | undefined): string | null {
  if (description === undefined || description === null) {
    return null;
  }
  const trimmed = description.trim();
  return trimmed === "" ? null : trimmed;
}

export function normalizeTemplateCurrency(currencyCode: string): string {
  const normalized = currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new SalaryTemplateError("UNSUPPORTED_CURRENCY", "Currency code must be a 3-letter ISO code");
  }
  return normalized;
}

function resolveComponentValue(
  component: SalaryComponent,
  currencyCode: string,
  overrideValue: string | number | undefined,
): string {
  let raw: string | number;
  if (overrideValue !== undefined) {
    raw = overrideValue;
  } else {
    if (component.calculationType === "FIXED" && component.defaultCurrencyCode !== currencyCode) {
      throw new SalaryTemplateError(
        "FIXED_COMPONENT_CURRENCY_MISMATCH",
        `Component ${component.code} fixed default is in ${component.defaultCurrencyCode ?? "another currency"}; provide an explicit value in ${currencyCode}`,
      );
    }
    raw = component.defaultValue;
  }

  let fraction;
  try {
    fraction = parseDecimalFraction(raw);
  } catch {
    throw new SalaryTemplateError(
      "INVALID_TEMPLATE_DATA",
      `Invalid value for component ${component.code}`,
    );
  }

  const cmp = compareFractions(fraction, ZERO);
  if (cmp < 0) {
    throw new SalaryTemplateError(
      "INVALID_TEMPLATE_DATA",
      `Value for component ${component.code} cannot be negative`,
    );
  }
  if (component.code === "BASIC" && cmp <= 0) {
    throw new SalaryTemplateError(
      "INVALID_BASIC_COMPONENT",
      "BASIC component value must be strictly positive",
    );
  }
  return typeof raw === "number" ? String(raw) : raw.trim();
}

export function resolveAndValidateTemplateComponents(
  items: SalaryTemplateComponentInput[],
  catalogComponents: SalaryComponent[],
  currencyCode: string,
): {
  normalizedComponents: NormalizedTemplateComponentData[];
  resolvedCatalog: SalaryComponent[];
} {
  if (items.length === 0) {
    throw new SalaryTemplateError("BASIC_COMPONENT_REQUIRED", "Template must include BASIC component");
  }

  const catalogById = new Map(catalogComponents.map((c) => [c.id, c]));
  const seenIds = new Set<string>();
  const normalizedComponents: NormalizedTemplateComponentData[] = [];
  const resolvedCatalog: SalaryComponent[] = [];
  let hasBasic = false;

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (seenIds.has(item.componentId)) {
      throw new SalaryTemplateError(
        "DUPLICATE_TEMPLATE_COMPONENT",
        "Duplicate components are not allowed in a salary template",
      );
    }
    seenIds.add(item.componentId);

    const component = catalogById.get(item.componentId);
    if (!component) {
      throw new SalaryTemplateError("COMPONENT_NOT_FOUND", `Salary component not found: ${item.componentId}`);
    }
    if (!component.isActive) {
      throw new SalaryTemplateError(
        "INACTIVE_COMPONENT_NOT_ALLOWED",
        `Inactive component ${component.code} cannot be assigned to a template`,
      );
    }

    const value = resolveComponentValue(component, currencyCode, item.value);
    if (component.code === "BASIC") {
      if (component.category !== "EARNING" || component.calculationType !== "FIXED") {
        throw new SalaryTemplateError(
          "INVALID_BASIC_COMPONENT",
          "BASIC must be a fixed earning component",
        );
      }
      hasBasic = true;
    }

    normalizedComponents.push({
      componentId: component.id,
      value,
      sortOrder: item.sortOrder ?? index + 1,
    });
    resolvedCatalog.push(component);
  }

  if (!hasBasic) {
    throw new SalaryTemplateError("BASIC_COMPONENT_REQUIRED", "Template must include the BASIC component");
  }

  return { normalizedComponents, resolvedCatalog };
}

export function validateCreateTemplateInput(
  input: CreateSalaryTemplateInput,
  catalogComponents: SalaryComponent[],
): NormalizedSalaryTemplateData {
  const name = normalizeTemplateName(input.name);
  const description = normalizeTemplateDescription(input.description);
  const currencyCode = normalizeTemplateCurrency(input.currencyCode);
  const { normalizedComponents } = resolveAndValidateTemplateComponents(
    input.components,
    catalogComponents,
    currencyCode,
  );
  return {
    name,
    description,
    currencyCode,
    isActive: input.isActive ?? true,
    components: normalizedComponents,
  };
}

export function validateUpdateTemplateInput(
  existing: SalaryTemplate,
  patch: UpdateSalaryTemplateInput,
  catalogComponents: SalaryComponent[],
): NormalizedSalaryTemplateData {
  if (Object.keys(patch).length === 0) {
    throw new SalaryTemplateError("INVALID_TEMPLATE_DATA", "At least one field must be provided for update");
  }
  const name = patch.name !== undefined ? normalizeTemplateName(patch.name) : existing.name;
  const description =
    patch.description !== undefined ? normalizeTemplateDescription(patch.description) : existing.description;
  const currencyCode =
    patch.currencyCode !== undefined ? normalizeTemplateCurrency(patch.currencyCode) : existing.currencyCode;
  const isActive = patch.isActive ?? existing.isActive;

  const sourceItems: SalaryTemplateComponentInput[] =
    patch.components ??
    existing.components.map((item) => ({
      componentId: item.componentId,
      value: item.value,
      sortOrder: item.sortOrder,
    }));

  const { normalizedComponents } = resolveAndValidateTemplateComponents(
    sourceItems,
    catalogComponents,
    currencyCode,
  );

  return {
    name,
    description,
    currencyCode,
    isActive,
    components: normalizedComponents,
  };
}
