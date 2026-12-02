import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { AuthForm } from "../components/AuthForm";
import { AuthLayout } from "../../../shared/components/AuthLayout";
import { useAuth } from "../state/auth-context";

const registrationNoticeSchema = z.object({ registeredEmail: z.string().email() });

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const registering = mode === "register";
  const notice = registrationNoticeSchema.safeParse(location.state);
  const { api, session, isLoading, sessionNotice, signIn } = useAuth();
  if (isLoading) { return null; }
  if (session) { return <Navigate to="/workspace" replace />; }

  return <AuthLayout><section className="auth-card">
    <div className="section-tag"><span className="tag-line" />{registering ? "LET’S GET STARTED" : "GOOD TO SEE YOU AGAIN"}</div>
    <h1>{registering ? "Your workspace awaits." : "Welcome back."}</h1>
    <p className="auth-description">{registering ? "Create your HR account and bring your team’s compensation into focus." : "Sign in to your account to pick up where you left off."}</p>
    {!registering && notice.success && <div className="form-success" role="status">Your account is ready. Sign in to continue.</div>}
    {!registering && sessionNotice && <div className="form-success" role="status">{sessionNotice}</div>}
    <AuthForm key={mode} mode={mode} initialEmail={!registering && notice.success ? notice.data.registeredEmail : ""}
      onSubmit={async (credentials) => {
        if (registering) {
          const account = await api.register(credentials);
          navigate("/login", { replace: true, state: { registeredEmail: account.email } });
        } else {
          await signIn(credentials);
          navigate("/workspace", { replace: true });
        }
      }} />
    <p className="auth-switch">{registering ? "Already have an account?" : "New to ACME?"}{" "}
      <Link to={registering ? "/login" : "/register"}>{registering ? "Sign in" : "Create an account"}</Link>
    </p>
    <div className="auth-note"><span aria-hidden="true">◇</span> Your people’s data deserves a secure home.</div>
  </section></AuthLayout>;
}
