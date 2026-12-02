import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const registrationSchema = credentialsSchema.extend({
  password: z.string().refine((password) => Array.from(password).length >= 8 &&
    /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) &&
    /[^\p{L}\p{N}\s]/u.test(password),
  "Use at least 8 characters with uppercase, lowercase, a number and a symbol."),
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  path: ["confirmPassword"], message: "Passwords do not match.",
});

export const accountSchema = z.object({ id: z.string().uuid(), email: z.string().email() });
export const accountResponseSchema = z.object({ data: accountSchema });
export const sessionSchema = z.object({
  account: accountSchema,
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  expiresAt: z.iso.datetime(),
});
export const sessionResponseSchema = z.object({ data: sessionSchema });
export type Credentials = z.infer<typeof credentialsSchema>;
export type Account = z.infer<typeof accountSchema>;
export type AuthSession = z.infer<typeof sessionSchema>;
