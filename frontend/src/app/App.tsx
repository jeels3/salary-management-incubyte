import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { createAuthApi } from "../features/auth/api/auth-api";
import type { AuthApi } from "../features/auth/api/auth-api";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { AuthProvider } from "../features/auth/state/AuthProvider";
import { WorkspacePage } from "../features/auth/pages/WorkspacePage";
import { createEmployeeApi, type EmployeeApi } from "../features/employees/api/employee-api";
import { EmployeesPage } from "../features/employees/pages/EmployeesPage";
import { EmployeeDetailPage } from "../features/employees/pages/EmployeeDetailPage";
import {
  createSalaryComponentApi,
  type SalaryComponentApi,
} from "../features/salary-components/api/salary-component-api";
import { SalaryComponentsPage } from "../features/salary-components/pages/SalaryComponentsPage";

const defaultAuthApi = createAuthApi();
const defaultEmployeeApi = createEmployeeApi();
const defaultSalaryComponentApi = createSalaryComponentApi();

export function App({
  api = defaultAuthApi,
  employeeApi = defaultEmployeeApi,
  salaryComponentApi = defaultSalaryComponentApi,
}: {
  api?: AuthApi;
  employeeApi?: EmployeeApi;
  salaryComponentApi?: SalaryComponentApi;
}) {
  return (
    <BrowserRouter>
      <AuthProvider api={api}>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/employees" element={<EmployeesPage api={employeeApi} />} />
          <Route path="/employees/:id" element={<EmployeeDetailPage api={employeeApi} />} />
          <Route path="/salary-components" element={<SalaryComponentsPage api={salaryComponentApi} />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
