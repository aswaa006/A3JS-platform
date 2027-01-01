# GitHub Integration Security (`GITHUB_SECURITY.md`)

- **CSRF Protection**: `GET /api/github/connect` sets an `HttpOnly`, `SameSite=Lax` cookie with an HMAC-SHA256 signed `state` payload bound to the authenticated Supabase `user.id` and short expiry (10 minutes).
- **Verified Identity**: `GET /api/github/callback` verifies `GET https://api.github.com/user` server-side; browser-supplied usernames/IDs are never trusted.
- **No Plaintext Tokens**: Installation tokens are minted ephemerally from `GITHUB_PRIVATE_KEY` and never written to PostgreSQL.
- **Webhook Security**: `X-Hub-Signature-256` verified with `timingSafeEqual`; `X-GitHub-Delivery` deduplicated in `github_webhook_deliveries`.
- **RLS**: `project_repositories` enforces owner/member read and owner-only insert/update/delete; `github_webhook_deliveries` has RLS enabled with no public/user policies.
