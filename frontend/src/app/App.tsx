import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { createAuthApi } from "../features/auth/api/auth-api";
import type { AuthApi } from "../features/auth/api/auth-api";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { AuthProvider } from "../features/auth/state/AuthProvider";
import { WorkspacePage } from "../features/auth/pages/WorkspacePage";
import { createEmployeeApi, type EmployeeApi } from "../features/employees/api/employee-api";
import { EmployeesPage } from "../features/employees/pages/EmployeesPage";
import { EmployeeDetailPage } from "../features/employees/pages/EmployeeDetailPage";

const defaultAuthApi = createAuthApi();
const defaultEmployeeApi = createEmployeeApi();

export function App({
  api = defaultAuthApi,
  employeeApi = defaultEmployeeApi,
}: {
  api?: AuthApi;
  employeeApi?: EmployeeApi;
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
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
