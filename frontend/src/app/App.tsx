import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { createAuthApi } from "../features/auth/api/auth-api";
import type { AuthApi } from "../features/auth/api/auth-api";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { AuthProvider } from "../features/auth/state/AuthProvider";
import { WorkspacePage } from "../features/auth/pages/WorkspacePage";

const defaultApi = createAuthApi();

export function App({ api = defaultApi }: { api?: AuthApi }) {
  return <BrowserRouter><AuthProvider api={api}><Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/workspace" element={<WorkspacePage />} />
    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes></AuthProvider></BrowserRouter>;
}
