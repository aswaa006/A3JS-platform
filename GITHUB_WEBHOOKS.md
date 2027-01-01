# GitHub Webhooks (`GITHUB_WEBHOOKS.md`)

Endpoint: `POST /api/webhooks/github`

- Verifies `X-Hub-Signature-256` against raw request body using `crypto.timingSafeEqual`.
- Deduplicates `X-GitHub-Delivery` IDs in `github_webhook_deliveries` for replay protection & idempotency.
- Handles `push` (updates `latest_commit_sha`, `last_synced_at`), `installation` (`deleted` -> `revoked` / `access_revoked`), `installation_repositories` (`removed` -> `access_revoked`), and `repository` (`deleted` -> `unavailable`).
