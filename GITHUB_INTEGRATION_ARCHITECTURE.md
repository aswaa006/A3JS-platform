# GitHub Integration Architecture

- **Identity + Repository Authorization**: Uses a single **GitHub App** (`OAuth user flow` for verified GitHub identity via `GET /user` + `Installation JWT/tokens` for least-privilege repository access).
- **Zero Plaintext Tokens**: `github_connections` stores `github_account_id`, `github_username`, `installation_id`, and `connection_status`. Installation tokens are minted ephemerally server-side from `GITHUB_PRIVATE_KEY` and never persisted.
- **Event-Driven Sync**: `POST /api/webhooks/github` receives `push`, `installation`, `installation_repositories`, and `repository` events to update `project_repositories` without polling.
