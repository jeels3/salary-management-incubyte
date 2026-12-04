import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { createAppQueryClient } from "../shared/api/query-client";
import { createAuthApi } from "../features/auth/api/auth-api";
import type { AuthApi } from "../features/auth/api/auth-api";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { AuthProvider } from "../features/auth/state/AuthProvider";
import { createEmployeeApi, type EmployeeApi } from "../features/employees/api/employee-api";
import { EmployeesPage } from "../features/employees/pages/EmployeesPage";
import { EmployeeDetailPage } from "../features/employees/pages/EmployeeDetailPage";
import {
  createSalaryComponentApi,
  type SalaryComponentApi,
} from "../features/salary-components/api/salary-component-api";
import { SalaryComponentsPage } from "../features/salary-components/pages/SalaryComponentsPage";
import {
  createSalaryStructureApi,
  type SalaryStructureApi,
} from "../features/salary-structures/api/salary-structure-api";
import {
  createSalaryTemplateApi,
  type SalaryTemplateApi,
} from "../features/salary-templates/api/salary-template-api";
import { SalaryTemplatesPage } from "../features/salary-templates/pages/SalaryTemplatesPage";
import { createFxApi, type FxApi } from "../features/fx/api/fx-api";
import { FxRatesPage } from "../features/fx/pages/FxRatesPage";
import { createAnalyticsApi, type AnalyticsApi } from "../features/analytics/api/analytics-api";
import { AnalyticsPage } from "../features/analytics/pages/AnalyticsPage";
import { createPayrollApi, type PayrollApi } from "../features/payroll/api/payroll-api";
import { PayrollDetailPage } from "../features/payroll/pages/PayrollDetailPage";
import { PayrollPage } from "../features/payroll/pages/PayrollPage";
import { SalarySlipPage } from "../features/payroll/pages/SalarySlipPage";

const defaultQueryClient = createAppQueryClient();
const defaultAuthApi = createAuthApi();
const defaultEmployeeApi = createEmployeeApi();
const defaultSalaryComponentApi = createSalaryComponentApi();
const defaultSalaryTemplateApi = createSalaryTemplateApi();
const defaultSalaryStructureApi = createSalaryStructureApi();
const defaultFxApi = createFxApi();
const defaultPayrollApi = createPayrollApi();
const defaultAnalyticsApi = createAnalyticsApi();

export function App({
  queryClient = defaultQueryClient,
  api = defaultAuthApi,
  employeeApi = defaultEmployeeApi,
  salaryComponentApi = defaultSalaryComponentApi,
  salaryTemplateApi = defaultSalaryTemplateApi,
  salaryStructureApi = defaultSalaryStructureApi,
  fxApi = defaultFxApi,
  payrollApi = defaultPayrollApi,
  analyticsApi = defaultAnalyticsApi,
}: {
  queryClient?: QueryClient;
  api?: AuthApi;
  employeeApi?: EmployeeApi;
  salaryComponentApi?: SalaryComponentApi;
  salaryTemplateApi?: SalaryTemplateApi;
  salaryStructureApi?: SalaryStructureApi;
  fxApi?: FxApi;
  payrollApi?: PayrollApi;
  analyticsApi?: AnalyticsApi;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider api={api}>
          <Routes>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/workspace" element={<Navigate to="/analytics" replace />} />
            <Route path="/employees" element={<EmployeesPage api={employeeApi} />} />
            <Route
              path="/employees/:id"
              element={
                <EmployeeDetailPage
                  api={employeeApi}
                  salaryStructureApi={salaryStructureApi}
                  salaryTemplateApi={salaryTemplateApi}
                  salaryComponentApi={salaryComponentApi}
                  payrollApi={payrollApi}
                />
              }
            />
            <Route path="/salary-components" element={<SalaryComponentsPage api={salaryComponentApi} />} />
            <Route
              path="/salary-templates"
              element={<SalaryTemplatesPage api={salaryTemplateApi} componentApi={salaryComponentApi} />}
            />
            <Route path="/fx-rates" element={<FxRatesPage api={fxApi} />} />
            <Route path="/payroll" element={<PayrollPage api={payrollApi} employeeApi={employeeApi} />} />
            <Route path="/payroll/:id" element={<PayrollDetailPage api={payrollApi} />} />
            <Route path="/payroll/:id/salary-slip" element={<SalarySlipPage api={payrollApi} />} />
            <Route path="/analytics" element={<AnalyticsPage api={analyticsApi} />} />
            <Route path="*" element={<Navigate to="/analytics" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
