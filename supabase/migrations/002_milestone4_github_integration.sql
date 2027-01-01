-- A3JS Platform — Milestone 4: GitHub Integration & Unlisted Security Fix

-- 1. Harden unlisted project access (replace open unlisted SELECT with share_token RPC)
alter table public.projects
  add column if not exists share_token text unique default encode(gen_random_bytes(16), 'hex');

drop policy if exists "projects_select_policy" on public.projects;
create policy "projects_select_policy"
  on public.projects for select
  using (
    visibility = 'public'
    or auth.uid() = owner_id
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = projects.id
        and pm.user_id = auth.uid()
        and pm.invitation_status = 'accepted'
    )
  );

create or replace function public.get_unlisted_project(p_share_token text)
returns setof public.projects
language sql
security definer
set search_path = public
as $$
  select *
  from public.projects
  where visibility = 'unlisted'
    and share_token = p_share_token
  limit 1;
$$;

-- 2. Extend github_connections with verified identity & installation metadata (no plaintext tokens)
alter table public.github_connections
  add column if not exists github_username text,
  add column if not exists github_avatar_url text,
  add column if not exists installation_account_login text,
  add column if not exists last_verified_at timestamptz;

alter table public.github_connections
  drop constraint if exists github_connections_connection_status_check;

alter table public.github_connections
  add constraint github_connections_connection_status_check
  check (connection_status in ('disconnected', 'pending', 'connected', 'revoked'));

-- 3. Project-to-Repository Mapping
create table if not exists public.project_repositories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  installation_id bigint,
  github_repo_id bigint not null,
  repo_owner text not null,
  repo_name text not null,
  full_name text not null,
  default_branch text not null default 'main',
  selected_branch text not null default 'main',
  visibility text not null default 'private',
  latest_commit_sha text,
  last_synced_at timestamptz,
  connection_status text not null default 'connected' check (
    connection_status in (
      'connected',
      'syncing',
      'sync_failed',
      'access_revoked',
      'unavailable',
      'disconnected'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_repositories_owner_id on public.project_repositories(owner_id);
create index if not exists idx_project_repositories_full_name on public.project_repositories(full_name);
create index if not exists idx_project_repositories_installation_id on public.project_repositories(installation_id);

drop trigger if exists trg_project_repositories_updated_at on public.project_repositories;
create trigger trg_project_repositories_updated_at
  before update on public.project_repositories
  for each row execute function public.set_updated_at();

alter table public.project_repositories enable row level security;

drop policy if exists "project_repositories_select" on public.project_repositories;
create policy "project_repositories_select"
  on public.project_repositories for select
  using (
    auth.uid() = owner_id
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = project_repositories.project_id
        and pm.user_id = auth.uid()
        and pm.invitation_status = 'accepted'
    )
  );

drop policy if exists "project_repositories_insert_owner" on public.project_repositories;
create policy "project_repositories_insert_owner"
  on public.project_repositories for insert
  with check (
    auth.uid() = owner_id
    and exists (
      select 1 from public.projects p
      where p.id = project_repositories.project_id and p.owner_id = auth.uid()
    )
  );

drop policy if exists "project_repositories_update_owner" on public.project_repositories;
create policy "project_repositories_update_owner"
  on public.project_repositories for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "project_repositories_delete_owner" on public.project_repositories;
create policy "project_repositories_delete_owner"
  on public.project_repositories for delete
  using (auth.uid() = owner_id);

-- 4. Webhook Delivery Log (Replay Protection & Idempotency; server-side only)
create table if not exists public.github_webhook_deliveries (
  delivery_id text primary key,
  event_type text not null,
  installation_id bigint,
  repository_full_name text,
  status text not null check (status in ('processed', 'ignored', 'failed')),
  error_message text,
  processed_at timestamptz not null default now()
);

alter table public.github_webhook_deliveries enable row level security;
-- No public/authenticated policies: only server-side service role accesses webhook delivery logs.
