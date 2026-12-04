import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { analyticsKeys, payrollKeys } from "../../../shared/api/query-keys";
import type { PayrollApi, PayrollFilters, UnpaidLeaveFilters } from "./payroll-api";

export function payrollListQueryOptions(
  api: PayrollApi,
  filters: PayrollFilters,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.list(filters),
    queryFn: () => api.list(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function payrollDetailQueryOptions(
  api: PayrollApi,
  id: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.detail(id),
    queryFn: () => api.getById(id),
    enabled: enabled && Boolean(id),
  });
}

export function payrollRunQueryOptions(
  api: PayrollApi,
  runId: string | null,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.run(runId ?? ""),
    queryFn: () => api.getRun(runId ?? ""),
    enabled: enabled && Boolean(runId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "QUEUED" || status === "RUNNING" ? 400 : false;
    },
  });
}

export function employeeNextSalaryQueryOptions(
  api: PayrollApi,
  employeeId: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.nextByEmployee(employeeId),
    queryFn: () => api.getNextByEmployee(employeeId),
    enabled: enabled && Boolean(employeeId),
  });
}

export function salarySlipByPayrollIdQueryOptions(
  api: PayrollApi,
  id: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.slipByPayrollId(id),
    queryFn: () => api.getSalarySlipByPayrollId(id),
    enabled: enabled && Boolean(id),
  });
}

export function unpaidLeaveEntriesQueryOptions(
  api: PayrollApi,
  filters: UnpaidLeaveFilters,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: payrollKeys.unpaidLeaveList(filters),
    queryFn: () => api.listUnpaidLeaveEntries(filters),
    enabled,
  });
}

export function useGeneratePayrollMutation(api: PayrollApi) {
  return useMutation({
    mutationFn: (input: { periodYear: number; periodMonth: number; paydayDay: number }) =>
      api.generate(input),
  });
}

export function useRecalculatePayrollMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.recalculate(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(payrollKeys.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
      void queryClient.invalidateQueries({
        queryKey: payrollKeys.nextByEmployee(updated.employeeId),
      });
    },
  });
}

export function useUpdatePaydayMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; paydayDay: number }) =>
      api.updatePayday(input.id, input.paydayDay),
    onSuccess: (updated) => {
      queryClient.setQueryData(payrollKeys.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.slips() });
    },
  });
}

export function useFinalizePayrollMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.finalize(id),
    onSuccess: (finalized) => {
      queryClient.setQueryData(payrollKeys.detail(finalized.id), finalized);
      void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.slips() });
      void queryClient.invalidateQueries({
        queryKey: payrollKeys.nextByEmployee(finalized.employeeId),
      });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
    },
  });
}

export function useFinalizePayrollPeriodMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { periodYear: number; periodMonth: number }) =>
      api.finalizePeriod(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: payrollKeys.all });
      void queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
    },
  });
}

export function useRecordUnpaidLeaveMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      employeeId: string;
      startDate: string;
      endDate?: string;
      leavePortion?: "1" | "0.5";
      reason?: string | null;
    }) => api.recordUnpaidLeaveDates(input),
    onSuccess: (_saved, input) => {
      void queryClient.invalidateQueries({ queryKey: payrollKeys.unpaidLeaves() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.details() });
      void queryClient.invalidateQueries({
        queryKey: payrollKeys.nextByEmployee(input.employeeId),
      });
    },
  });
}

export function useDeleteUnpaidLeaveMutation(api: PayrollApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { employeeId: string; leaveDate: string }) =>
      api.deleteUnpaidLeaveEntry(input.employeeId, input.leaveDate),
    onSuccess: (_deleted, input) => {
      void queryClient.invalidateQueries({ queryKey: payrollKeys.unpaidLeaves() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.details() });
      void queryClient.invalidateQueries({
        queryKey: payrollKeys.nextByEmployee(input.employeeId),
      });
    },
  });
}

export function useLookupSalarySlipMutation(api: PayrollApi) {
  return useMutation({
    mutationFn: (input: { employeeId: string; periodYear: number; periodMonth: number }) =>
      api.getSalarySlip(input.employeeId, input.periodYear, input.periodMonth),
  });
}

export function useFetchPayrollDetailMutation(api: PayrollApi) {
  return useMutation({
    mutationFn: (id: string) => api.getById(id),
  });
}

export function useDownloadSalarySlipPdfMutation(api: PayrollApi) {
  return useMutation({
    mutationFn: (
      input:
        | { mode: "byPayrollId"; id: string; fallbackFilename?: string }
        | { mode: "byPeriod"; employeeId: string; periodYear: number; periodMonth: number },
    ) =>
      input.mode === "byPayrollId"
        ? api.downloadSalarySlipPdfByPayrollId(input.id, input.fallbackFilename)
        : api.downloadSalarySlipPdf(input.employeeId, input.periodYear, input.periodMonth),
  });
}
