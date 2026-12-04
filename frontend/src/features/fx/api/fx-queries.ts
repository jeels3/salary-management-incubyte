import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { analyticsKeys, currencyKeys, fxRateKeys } from "../../../shared/api/query-keys";
import type { FxApi } from "./fx-api";
import type {
  CurrencyFormValues,
  FxConvertFormValues,
  FxRateFormValues,
} from "../schemas/fx.schemas";

export function allCurrenciesQueryOptions(api: FxApi, enabled: boolean) {
  return queryOptions({
    queryKey: currencyKeys.list(true),
    queryFn: () => api.listCurrencies(true),
    enabled,
  });
}

export function fxRateListQueryOptions(
  api: FxApi,
  filters: { currencyCode?: string; asOf?: string },
  enabled: boolean,
) {
  return queryOptions({
    queryKey: fxRateKeys.list(filters),
    queryFn: () => api.listFxRates(filters),
    enabled,
  });
}

export function useCreateCurrencyMutation(api: FxApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: CurrencyFormValues) => api.createCurrency(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: currencyKeys.all });
    },
  });
}

export function useToggleCurrencyMutation(api: FxApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { code: string; isActive: boolean }) =>
      api.updateCurrency(input.code, { isActive: input.isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: currencyKeys.all });
    },
  });
}

export function useCreateFxRateMutation(api: FxApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: FxRateFormValues) => api.createFxRate(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: fxRateKeys.all });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
    },
  });
}

export function useConvertToUsdMutation(api: FxApi) {
  return useMutation({
    mutationFn: (values: FxConvertFormValues) => api.convertToUsd(values),
  });
}
