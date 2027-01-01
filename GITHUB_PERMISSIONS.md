# GitHub App Permissions (`GITHUB_PERMISSIONS.md`)

- `metadata: read` — Required to identify repository ID, owner, name, visibility, and default branch.
- `contents: read` — Required to read branch head SHAs and (in Milestones 5–6) `component.manifest.json` / build inputs.
- `pull_requests: write` — Reserved strictly for Milestone 5 automated PRs to `A3JS-components`; never used to modify developer repositories.
- `checks: read` — Inspect CI validation status.
