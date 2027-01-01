# Row Level Security (`RLS_SECURITY.md`)

All tables enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- `profiles`: Public read; insert/update restricted to `auth.uid() = id`.
- `projects`: `SELECT` allowed for `public`, `auth.uid() = owner_id`, or accepted `project_members`. `unlisted` projects are accessed strictly via `get_unlisted_project(p_share_token)` RPC so they cannot be enumerated via table queries. `INSERT`/`DELETE` strictly `auth.uid() = owner_id`; `UPDATE` allowed for owner or accepted `editor`/`owner` member.
- `project_members`: Managed strictly by `projects.owner_id = auth.uid()`.
- `project_repositories`: `SELECT` allowed for owner or accepted project member; `INSERT`/`UPDATE`/`DELETE` strictly `auth.uid() = owner_id`.
- `github_webhook_deliveries`: RLS enabled with no public/authenticated policies (server-side service role only).
- Service-role keys are never prefixed with `NEXT_PUBLIC_` and never sent to the browser.
