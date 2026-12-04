import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { salaryTemplateKeys } from "../../../shared/api/query-keys";
import type { SalaryTemplateApi } from "./salary-template-api";
import type {
  SalaryTemplateDraftItem,
  SalaryTemplateFilters,
} from "../schemas/salary-template.schemas";

export interface SalaryTemplateMutationPayload {
  name: string;
  description: string;
  currencyCode: string;
  isActive: boolean;
  components: SalaryTemplateDraftItem[];
}

export function salaryTemplateListQueryOptions(
  api: SalaryTemplateApi,
  filters: SalaryTemplateFilters,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: salaryTemplateKeys.list(filters),
    queryFn: () => api.list(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useSaveSalaryTemplateMutation(api: SalaryTemplateApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: string; payload: SalaryTemplateMutationPayload }) =>
      input.id ? api.update(input.id, input.payload) : api.create(input.payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: salaryTemplateKeys.all });
    },
  });
}

export function usePreviewSalaryTemplateMutation(api: SalaryTemplateApi) {
  return useMutation({
    mutationFn: (input: { currencyCode: string; components: SalaryTemplateDraftItem[] }) =>
      api.preview(input),
  });
}
