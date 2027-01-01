const VERCEL_HOST_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i;
const COMMIT_SHA_RE = /^[0-9a-f]{7,40}$/i;

export function validateExternalDeploymentUrl(
  rawUrl: string
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Deployment URL is required." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Deployment URL must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Deployment URL must not contain embedded credentials." };
  }
  if (!VERCEL_HOST_RE.test(parsed.hostname)) {
    return {
      ok: false,
      error: "Deployment host must be an approved *.vercel.app domain.",
    };
  }

  // Strip trailing slash for root URLs
  const normalizedUrl = parsed.origin + (parsed.pathname === "/" ? "" : parsed.pathname);
  return { ok: true, normalizedUrl };
}

export function validateOptionalCommitSha(sha?: string | null): {
  ok: boolean;
  value: string | null;
} {
  if (!sha || !sha.trim()) {
    return { ok: true, value: null };
  }
  const clean = sha.trim().toLowerCase();
  if (!COMMIT_SHA_RE.test(clean)) {
    return { ok: false, value: null };
  }
  return { ok: true, value: clean };
}
