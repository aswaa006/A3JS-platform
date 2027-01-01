-- A3JS Platform — Migration 008: Vercel OAuth Connections & Automated Deployment Sync
-- Forward-only, idempotent. Do not apply to production without review.

-- 1. Per-developer Vercel OAuth connection (tokens encrypted server-side)
create table if not exists public.vercel_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  vercel_user_id text,
  vercel_username text,
  vercel_team_id text,
  vercel_team_slug text,
  installation_id text,
  encrypted_access_token text,
  token_expires_at timestamptz,
  connection_status text not null default 'disconnected' check (
    connection_status in ('disconnected', 'connected', 'expired', 'revoked')
  ),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_vercel_connections_updated_at on public.vercel_connections;
create trigger trg_vercel_connections_updated_at
  before update on public.vercel_connections
  for each row execute function public.set_updated_at();

alter table public.vercel_connections enable row level security;

drop policy if exists "vercel_connections_self_all" on public.vercel_connections;
create policy "vercel_connections_self_all"
  on public.vercel_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Project-to-Vercel Project Link & Active Production Deployment Metadata
create table if not exists public.project_vercel_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  vercel_project_id text not null,
  vercel_project_name text not null,
  vercel_team_id text,
  repo_full_name text not null,
  production_branch text not null default 'main',
  framework text not null default 'vite',
  active_production_url text,
  active_deployment_id text,
  active_commit_sha text,
  active_deployed_at timestamptz,
  last_deployment_id text,
  last_deployment_state text check (
    last_deployment_state is null or last_deployment_state in ('QUEUED', 'BUILDING', 'READY', 'ERROR', 'CANCELED')
  ),
  last_deployment_url text,
  last_deployment_branch text,
  last_commit_sha text,
  last_deployment_created_at timestamptz,
  last_deployment_completed_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_vercel_links_owner on public.project_vercel_links(owner_id);
create index if not exists idx_project_vercel_links_vercel_project on public.project_vercel_links(vercel_project_id);

drop trigger if exists trg_project_vercel_links_updated_at on public.project_vercel_links;
create trigger trg_project_vercel_links_updated_at
  before update on public.project_vercel_links
  for each row execute function public.set_updated_at();

alter table public.project_vercel_links enable row level security;

drop policy if exists "project_vercel_links_select" on public.project_vercel_links;
create policy "project_vercel_links_select"
  on public.project_vercel_links for select
  using (
    auth.uid() = owner_id
    or public.is_accepted_project_member(project_id)
    or exists (
      select 1 from public.projects p
      where p.id = project_vercel_links.project_id
        and p.visibility = 'public'
    )
  );

drop policy if exists "project_vercel_links_owner_write" on public.project_vercel_links;
create policy "project_vercel_links_owner_write"
  on public.project_vercel_links for all
  using (
    auth.uid() = owner_id
    and public.is_project_owner(project_id)
  )
  with check (
    auth.uid() = owner_id
    and public.is_project_owner(project_id)
  );

-- 3. Track external Vercel deployment ID on public.deployments for idempotent sync
alter table public.deployments
  add column if not exists vercel_deployment_id text unique;

-- 4. Webhook idempotency table (service_role only)
create table if not exists public.vercel_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  delivery_key text not null unique,
  event_type text not null,
  vercel_project_id text,
  deployment_id text,
  status text not null default 'processed' check (status in ('processed', 'ignored', 'failed')),
  error_message text,
  received_at timestamptz not null default now()
);

alter table public.vercel_webhook_deliveries enable row level security;

-- 5. Least-privilege grants
grant select, insert, update, delete on table public.vercel_connections to authenticated;
grant select on table public.project_vercel_links to anon;
grant select, insert, update, delete on table public.project_vercel_links to authenticated;
grant all on table public.vercel_connections, public.project_vercel_links, public.vercel_webhook_deliveries to service_role;
