import { useState } from "react";
import type { FormEvent } from "react";
import { credentialsSchema, registrationSchema } from "../schemas/auth.schemas";
import type { Credentials } from "../schemas/auth.schemas";
import { authErrorMessage } from "../api/auth-error";

type FormValues = { email: string; password: string; confirmPassword: string };
type FieldErrors = Partial<Record<keyof FormValues, string>>;

interface AuthFormProps {
  mode: "login" | "register";
  initialEmail?: string;
  onSubmit(credentials: Credentials): Promise<void>;
}

export function AuthForm({ mode, initialEmail = "", onSubmit }: AuthFormProps) {
  const registering = mode === "register";
  const [values, setValues] = useState<FormValues>({ email: initialEmail, password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) { return; }
    const result = (registering ? registrationSchema : credentialsSchema).safeParse(values);
    setError("");
    if (!result.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if ((field === "email" || field === "password" || field === "confirmPassword") && !fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await onSubmit({ email: result.data.email, password: result.data.password });
    } catch (failure) {
      setError(authErrorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={(event) => { void submit(event); }} noValidate aria-busy={pending}>
    {error && <div className="form-alert" role="alert">{error}</div>}
    <div className="field">
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com"
        value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })}
        required disabled={pending} aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} />
      {errors.email && <p className="field-error" id="email-error">{errors.email}</p>}
    </div>
    <div className="field">
      <label htmlFor="password">Password</label>
      <div className="password-field">
        <input id="password" name="password" type={passwordVisible ? "text" : "password"}
          autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "Create a strong password" : "Enter your password"}
          value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })}
          required disabled={pending} aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : registering ? "password-hint" : undefined} />
        <button className="password-toggle" type="button" disabled={pending}
          aria-label={passwordVisible ? "Hide password" : "Show password"} aria-pressed={passwordVisible}
          onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? "Hide" : "Show"}</button>
      </div>
      {registering && <p className="field-hint" id="password-hint">At least 8 characters, with uppercase, lowercase, a number and a symbol.</p>}
      {errors.password && <p className="field-error" id="password-error">{errors.password}</p>}
    </div>
    {registering && <div className="field">
      <label htmlFor="confirm-password">Confirm password</label>
      <input id="confirm-password" name="confirmPassword" type={passwordVisible ? "text" : "password"}
        autoComplete="new-password" placeholder="Enter your password again" value={values.confirmPassword}
        onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })}
        required disabled={pending} aria-invalid={!!errors.confirmPassword}
        aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined} />
      {errors.confirmPassword && <p className="field-error" id="confirm-password-error">{errors.confirmPassword}</p>}
    </div>}
    <button className="primary-button" type="submit" disabled={pending}>
      {pending ? registering ? "Creating account…" : "Signing in…" : registering ? "Create account" : "Sign in"}
    </button>
  </form>;
}
