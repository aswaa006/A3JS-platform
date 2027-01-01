# Project-to-Repository Mapping (`REPOSITORY_MAPPING.md`)

- Table: `public.project_repositories` (`002_milestone4_github_integration.sql`).
- Each A3JS project maps to one primary GitHub repository (`unique(project_id)`), storing `installation_id`, `github_repo_id`, `full_name`, `selected_branch`, `latest_commit_sha`, `last_synced_at`, and `connection_status`.
- Linking (`POST /api/projects/[id]/repository`) verifies both A3JS project ownership and GitHub App installation access before saving.
