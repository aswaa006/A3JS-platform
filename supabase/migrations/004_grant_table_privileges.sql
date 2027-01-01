-- A3JS Platform — Minimum Required Table & Function Grants for anon and authenticated
-- Preserves all Row Level Security (RLS) policies; RLS remains the row-level authority.

grant usage on schema public to anon, authenticated;

-- 1. profiles (public read; authenticated self-manage via RLS)
grant select on table public.profiles to anon;
grant select, insert, update on table public.profiles to authenticated;

-- 2. projects (public read; authenticated CRUD via RLS)
grant select on table public.projects to anon;
grant select, insert, update, delete on table public.projects to authenticated;

-- 3. project_members (authenticated only; owner-managed via RLS)
grant select, insert, update, delete on table public.project_members to authenticated;

-- 4. github_connections (authenticated self-only via RLS)
grant select, insert, update, delete on table public.github_connections to authenticated;

-- 5. project_repositories (authenticated owner/member read, owner write via RLS)
grant select, insert, update, delete on table public.project_repositories to authenticated;

-- 6. deployments (public read for public projects; authenticated owner write via RLS)
grant select on table public.deployments to anon;
grant select, insert, update, delete on table public.deployments to authenticated;

-- 7. component_submissions (public read for approved; authenticated insert via RLS)
grant select on table public.component_submissions to anon;
grant select, insert on table public.component_submissions to authenticated;

-- 8. Unlisted share-link RPC (strictly no direct table enumeration)
grant execute on function public.get_unlisted_project(text) to anon, authenticated;

-- Note: public.github_webhook_deliveries intentionally receives NO grants for anon or authenticated.
