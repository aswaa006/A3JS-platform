export const USERNAME_REGEX = /^[a-z0-9][a-z0-9_-]{2,38}$/;
export const INTERNAL_AUTH_DOMAIN = "accounts.a3js.invalid";

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_REGEX.test(username);
}

export function toInternalAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function isSyntheticInternalEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${INTERNAL_AUTH_DOMAIN}`));
}
