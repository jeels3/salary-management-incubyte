import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { employeeKeys, payrollKeys, salaryStructureKeys } from "../../../shared/api/query-keys";
import type { EmployeeApi } from "./employee-api";
import type {
  CreateEmployeeFormInput,
  EmployeeListFilters,
  UpdateEmployeeFormInput,
} from "../schemas/employee.schemas";

export function employeeListQueryOptions(
  api: EmployeeApi,
  filters: EmployeeListFilters,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: employeeKeys.list(filters),
    queryFn: () => api.list(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function employeeDetailQueryOptions(
  api: EmployeeApi,
  id: string,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: employeeKeys.detail(id),
    queryFn: () => api.getById(id),
    enabled: enabled && Boolean(id),
  });
}

export function useCreateEmployeeMutation(api: EmployeeApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEmployeeFormInput) => api.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: employeeKeys.lists() });
    },
  });
}

export function useUpdateEmployeeMutation(api: EmployeeApi, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateEmployeeFormInput) => api.update(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(employeeKeys.detail(id), updated);
      void queryClient.invalidateQueries({ queryKey: employeeKeys.lists() });
    },
  });
}

export function useEmployeeLifecycleMutation(api: EmployeeApi, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { action: "deactivate" | "reactivate"; date: string }) =>
      input.action === "deactivate"
        ? api.deactivate(id, input.date)
        : api.reactivate(id, input.date),
    onSuccess: (updated) => {
      queryClient.setQueryData(employeeKeys.detail(id), updated);
      void queryClient.invalidateQueries({ queryKey: employeeKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: payrollKeys.nextByEmployee(id) });
      void queryClient.invalidateQueries({
        queryKey: salaryStructureKeys.byEmployee(id, true),
      });
    },
  });
}
