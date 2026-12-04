import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  currencyKeys,
  salaryComponentKeys,
  salaryTemplateKeys,
} from "../../../shared/api/query-keys";
import type { SalaryComponentApi } from "./salary-component-api";
import type {
  SalaryComponentFilters,
  SalaryComponentFormValues,
} from "../schemas/salary-component.schemas";

export function activeCurrenciesQueryOptions(
  api: SalaryComponentApi,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: currencyKeys.list(false),
    queryFn: () => api.listCurrencies(),
    enabled,
  });
}

export function salaryComponentListQueryOptions(
  api: SalaryComponentApi,
  filters: SalaryComponentFilters,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: salaryComponentKeys.list(filters),
    queryFn: () => api.list(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useSaveSalaryComponentMutation(api: SalaryComponentApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: string; values: SalaryComponentFormValues }) =>
      input.id ? api.update(input.id, input.values) : api.create(input.values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: salaryComponentKeys.all });
      void queryClient.invalidateQueries({ queryKey: salaryTemplateKeys.all });
    },
  });
}
