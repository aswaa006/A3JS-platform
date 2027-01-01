# Database Schema (`001_initial_schema.sql`)

- `profiles`: Developer identity (`id -> auth.users`, unique `username`, `display_name`, `bio`, `github_username`, `website_url`). Auto-populated via `handle_new_user()` trigger.
- `projects`: Project metadata (`owner_id -> profiles`, `name`, unique `(owner_id, slug)`, `description`, `project_type`, `visibility` `public|private|unlisted`, `status`).
- `project_members`: Collaboration foundation (`project_id`, `user_id`, `role` `owner|editor|viewer`, `invitation_status`).
- `github_connections`, `deployments`, `component_submissions`: Milestone 4–6 metadata tables (no plaintext tokens).
