export function meetsPasswordPolicy(password: string): boolean {
  return Array.from(password).length >= 8 &&
    /[A-Z]/.test(password) && /[a-z]/.test(password) &&
    /[0-9]/.test(password) && /[^\p{L}\p{N}\s]/u.test(password);
}
