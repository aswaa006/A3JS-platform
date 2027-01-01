# Row Level Security (`RLS_SECURITY.md`)

All tables enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- `profiles`: Public read; insert/update restricted to `auth.uid() = id`.
- `projects`: `SELECT` allowed for `public`/`unlisted` or `auth.uid() = owner_id` or accepted `project_members`. `INSERT` and `DELETE` strictly `auth.uid() = owner_id`. `UPDATE` allowed for owner or accepted `editor`/`owner` member.
- `project_members`: Managed strictly by `projects.owner_id = auth.uid()`.
- Service-role keys are never prefixed with `NEXT_PUBLIC_` and never sent to the browser.
