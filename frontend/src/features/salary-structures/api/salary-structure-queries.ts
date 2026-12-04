import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { payrollKeys, salaryStructureKeys } from "../../../shared/api/query-keys";
import type { SalaryTemplateDraftItem } from "../../salary-templates/schemas/salary-template.schemas";
import type { SalaryStructureApi } from "./salary-structure-api";

export function employeeSalaryStructuresQueryOptions(
  api: SalaryStructureApi,
  employeeId: string,
  includeInvalidated: boolean,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: salaryStructureKeys.byEmployee(employeeId, includeInvalidated),
    queryFn: () => api.listByEmployee(employeeId, includeInvalidated),
    enabled: enabled && Boolean(employeeId),
  });
}

export function useSaveSalaryStructureMutation(
  api: SalaryStructureApi,
  employeeId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | {
            mode: "assign";
            sourceTemplateId: string | null;
            currencyCode: string;
            effectiveFrom: string;
            components: SalaryTemplateDraftItem[];
          }
        | {
            mode: "update";
            structureId: string;
            sourceTemplateId: string | null;
            currencyCode: string;
            components: SalaryTemplateDraftItem[];
          },
    ) =>
      input.mode === "update"
        ? api.update(input.structureId, {
            sourceTemplateId: input.sourceTemplateId,
            currencyCode: input.currencyCode,
            components: input.components,
          })
        : api.assign(employeeId, {
            sourceTemplateId: input.sourceTemplateId,
            currencyCode: input.currencyCode,
            effectiveFrom: input.effectiveFrom,
            components: input.components,
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: salaryStructureKeys.byEmployee(employeeId, true),
      });
      void queryClient.invalidateQueries({
        queryKey: payrollKeys.nextByEmployee(employeeId),
      });
    },
  });
}

export function useApplicableSalaryStructureMutation(
  api: SalaryStructureApi,
  employeeId: string,
) {
  return useMutation({
    mutationFn: (asOf: string) => api.getApplicable(employeeId, asOf),
  });
}
