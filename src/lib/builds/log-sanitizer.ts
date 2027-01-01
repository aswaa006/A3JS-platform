import { MAX_LOG_CHARS } from "./constants.ts";

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/gh[pousr]_[A-Za-z0-9_]{16,}/g, "[REDACTED_GITHUB_TOKEN]"],
  [/github_pat_[A-Za-z0-9_]{20,}/g, "[REDACTED_GITHUB_PAT]"],
  [/sb_(secret|publishable)_[A-Za-z0-9_-]{12,}/g, "[REDACTED_SUPABASE_KEY]"],
  [/Bearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [REDACTED_TOKEN]"],
  [/https:\/\/x-access-token:[^@]+@/gi, "https://x-access-token:[REDACTED]@"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]"],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[REDACTED_JWT]"],
];

export function sanitizeBuildLogs(raw: string): string {
  let clean = raw;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    clean = clean.replace(pattern, replacement);
  }
  if (clean.length > MAX_LOG_CHARS) {
    clean = "... [older logs truncated] ...\n" + clean.slice(clean.length - MAX_LOG_CHARS);
  }
  return clean;
}
