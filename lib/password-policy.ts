// Mirrors server/user/credentials.go; the server has the final say.

export const MIN_PASSWORD_LENGTH = 10;
// bcrypt's limit, in UTF-8 bytes.
const MAX_PASSWORD_BYTES = 72;

export type PasswordRule = { id: string; label: string; test: (password: string) => boolean };

export const PASSWORD_RULES: PasswordRule[] = [
  { id: "length", label: `At least ${MIN_PASSWORD_LENGTH} characters`, test: (pw) => [...pw].length >= MIN_PASSWORD_LENGTH },
  { id: "letter", label: "A letter", test: (pw) => /\p{L}/u.test(pw) },
  { id: "number", label: "A number", test: (pw) => /\p{Nd}/u.test(pw) },
];

// Problems no checklist row covers, worded for display.
export function passwordProblem(password: string, email?: string): string | null {
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return "That password is too long";
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) return "Your password can't be your email";
  return null;
}

export function isAcceptablePassword(password: string, confirm: string, email?: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password)) && !passwordProblem(password, email) && password === confirm;
}
