import { ui } from "@/content/ui";

/** The server's rules (backend/app/schemas.py), checked here so the form can say it before it is sent. */
export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

/** What is wrong with a new password, or null. Nothing is wrong with one that has not been typed yet. */
export function passwordProblem(password: string): string | null {
  if (!password) return null;
  if (password.length < MIN_PASSWORD_LENGTH) return ui.settings.passwordHint(MIN_PASSWORD_LENGTH);
  return new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES ? ui.settings.passwordTooLong : null;
}
