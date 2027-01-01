# GitHub App Setup Guide (`GITHUB_APP_SETUP.md`)

1. Go to GitHub -> **Settings -> Developer settings -> GitHub Apps -> New GitHub App**.
2. **GitHub App name**: `a3js-platform` (or your chosen slug -> `GITHUB_APP_SLUG`).
3. **Homepage URL**: `https://<your-vercel-domain>` (or `http://localhost:3000` for dev).
4. **Callback URL**: `https://<your-domain>/api/github/callback` (add `http://localhost:3000/api/github/callback` for local dev).
5. **Webhook URL**: `https://<your-domain>/api/webhooks/github` + generate a strong `GITHUB_WEBHOOK_SECRET`.
6. **Permissions (Least Privilege)**:
   - Repository **Metadata**: `Read-only`
   - Repository **Contents**: `Read-only`
   - Repository **Pull requests**: `Read & write` (reserved for Milestone 5 `A3JS-components` PRs)
   - Repository **Checks**: `Read-only`
7. **Subscribe to events**: `Installation`, `Installation repositories`, `Push`, `Repository`.
8. Generate a **Private key** (`.pem`) and set `GITHUB_APP_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, and `STATE_SIGNING_SECRET` in `.env.local` / Vercel.
