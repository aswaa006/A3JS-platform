# Database Schema (`001_initial_schema.sql` + `002_milestone4_github_integration.sql`)

- `profiles`: Developer identity (`id -> auth.users`, unique `username`, `display_name`, `bio`, `github_username`, `website_url`). Auto-populated via `handle_new_user()` trigger.
- `projects`: Project metadata (`owner_id -> profiles`, `name`, unique `(owner_id, slug)`, `description`, `project_type`, `visibility` `public|private|unlisted`, `share_token`, `status`).
- `project_members`: Collaboration foundation (`project_id`, `user_id`, `role` `owner|editor|viewer`, `invitation_status`).
- `github_connections`: Verified GitHub identity (`github_account_id`, `github_username`, `installation_id`, `connection_status`) — no plaintext tokens.
- `project_repositories`: Primary GitHub repository mapping (`project_id`, `owner_id`, `installation_id`, `github_repo_id`, `full_name`, `selected_branch`, `latest_commit_sha`, `connection_status`).
- `github_webhook_deliveries`: Replay-protection & idempotency log (`delivery_id`, `event_type`, `status`).
- `deployments`, `component_submissions`: Milestone 5–6 metadata tables.
