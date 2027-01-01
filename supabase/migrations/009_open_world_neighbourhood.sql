-- A3JS Platform — Migration 009: Shared Open World & Neighbourhood Placement System
-- Forward-only, idempotent. Do not apply to production without review.

-- 1. Admin flag on profiles (server/DB-controlled)
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

create or replace function public.is_world_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_admin = true
  );
$$;

-- 2. World Configuration
create table if not exists public.world_configs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  ground_width numeric not null default 160,
  ground_depth numeric not null default 160,
  spawn_x numeric not null default 0,
  spawn_y numeric not null default 0,
  spawn_z numeric not null default 14,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_world_configs_updated_at on public.world_configs;
create trigger trg_world_configs_updated_at
  before update on public.world_configs
  for each row execute function public.set_updated_at();

-- 3. Expandable Neighbourhood Plots
create table if not exists public.world_plots (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.world_configs(id) on delete cascade,
  plot_code text not null unique,
  label text not null,
  zone text not null default 'Avenue North',
  pos_x numeric not null,
  pos_y numeric not null default 0,
  pos_z numeric not null,
  rotation_y numeric not null default 0,
  width numeric not null default 16,
  depth numeric not null default 16,
  max_height numeric not null default 14,
  status text not null default 'available' check (
    status in ('available', 'pending_approval', 'approved', 'occupied', 'unavailable')
  ),
  assigned_project_id uuid references public.projects(id) on delete set null,
  assigned_owner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_world_plots_world_status on public.world_plots(world_id, status);

drop trigger if exists trg_world_plots_updated_at on public.world_plots;
create trigger trg_world_plots_updated_at
  before update on public.world_plots
  for each row execute function public.set_updated_at();

-- 4. Placement Requests
create table if not exists public.world_placement_requests (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.world_configs(id) on delete cascade,
  plot_id uuid not null references public.world_plots(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  developer_id uuid not null references public.profiles(id) on delete cascade,
  project_name text not null,
  deployment_url text not null default '',
  scene_package_version text not null,
  scene_package jsonb not null,
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'rejected', 'published', 'revoked')
  ),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_unique_active_request_project_plot
  on public.world_placement_requests(project_id, plot_id)
  where status in ('pending', 'approved');

create unique index if not exists idx_unique_claimed_plot
  on public.world_placement_requests(plot_id)
  where status in ('pending', 'approved', 'published');

create index if not exists idx_world_requests_developer on public.world_placement_requests(developer_id);
create index if not exists idx_world_requests_status on public.world_placement_requests(status);

drop trigger if exists trg_world_placement_requests_updated_at on public.world_placement_requests;
create trigger trg_world_placement_requests_updated_at
  before update on public.world_placement_requests
  for each row execute function public.set_updated_at();

-- 5. Published World Houses
create table if not exists public.world_houses (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.world_configs(id) on delete cascade,
  plot_id uuid not null unique references public.world_plots(id) on delete cascade,
  project_id uuid not null unique references public.projects(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null references public.world_placement_requests(id) on delete cascade,
  title text not null,
  developer_username text not null default 'developer',
  standalone_url text not null default '',
  scene_package_version text not null,
  scene_package jsonb not null,
  previous_scene_package jsonb,
  previous_version text,
  status text not null default 'published' check (status in ('published', 'removed', 'revoked')),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_world_houses_status on public.world_houses(status);

drop trigger if exists trg_world_houses_updated_at on public.world_houses;
create trigger trg_world_houses_updated_at
  before update on public.world_houses
  for each row execute function public.set_updated_at();

-- 6. Publish & Moderation History
create table if not exists public.world_publish_history (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.world_configs(id) on delete cascade,
  plot_id uuid references public.world_plots(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('requested', 'approved', 'rejected', 'published', 'updated', 'rolled_back', 'removed', 'revoked')),
  version text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Seed Default Neighbourhood & 12 Expandable Plots
insert into public.world_configs (slug, name, description, ground_width, ground_depth, spawn_x, spawn_y, spawn_z)
values (
  'default-neighbourhood',
  'A3JS Neighbourhood',
  'Shared interactive 3D neighbourhood where A3JS developers place procedural Three.js houses.',
  160,
  160,
  0,
  0,
  14
)
on conflict (slug) do nothing;

with cfg as (
  select id from public.world_configs where slug = 'default-neighbourhood' limit 1
)
insert into public.world_plots (world_id, plot_code, label, zone, pos_x, pos_y, pos_z, rotation_y, width, depth, max_height)
select cfg.id, v.plot_code, v.label, v.zone, v.pos_x, 0, v.pos_z, v.rotation_y, 16, 16, 14
from cfg,
(values
  ('PLOT-A1', 'Maple Street 01', 'West Avenue', -36, -18, 0),
  ('PLOT-A2', 'Maple Street 02', 'West Avenue', -14, -18, 0),
  ('PLOT-A3', 'Maple Street 03', 'Central Avenue', 14, -18, 0),
  ('PLOT-A4', 'Maple Street 04', 'East Avenue', 36, -18, 0),
  ('PLOT-B1', 'Cedar Lane 01', 'West Avenue', -36, 18, 3.14159),
  ('PLOT-B2', 'Cedar Lane 02', 'West Avenue', -14, 18, 3.14159),
  ('PLOT-B3', 'Cedar Lane 03', 'Central Avenue', 14, 18, 3.14159),
  ('PLOT-B4', 'Cedar Lane 04', 'East Avenue', 36, 18, 3.14159),
  ('PLOT-C1', 'Parkview 01', 'North Crescent', -24, -44, 0),
  ('PLOT-C2', 'Parkview 02', 'North Crescent', 0, -44, 0),
  ('PLOT-C3', 'Parkview 03', 'North Crescent', 24, -44, 0),
  ('PLOT-C4', 'Southgate 01', 'South Boulevard', 24, 44, 3.14159)
) as v(plot_code, label, zone, pos_x, pos_z, rotation_y)
on conflict (plot_code) do nothing;

-- 8. Row Level Security
alter table public.world_configs enable row level security;
alter table public.world_plots enable row level security;
alter table public.world_placement_requests enable row level security;
alter table public.world_houses enable row level security;
alter table public.world_publish_history enable row level security;

drop policy if exists "world_configs_select" on public.world_configs;
create policy "world_configs_select" on public.world_configs for select using (true);

drop policy if exists "world_configs_admin_write" on public.world_configs;
create policy "world_configs_admin_write" on public.world_configs for all
  using (public.is_world_admin()) with check (public.is_world_admin());

drop policy if exists "world_plots_select" on public.world_plots;
create policy "world_plots_select" on public.world_plots for select using (true);

drop policy if exists "world_plots_admin_write" on public.world_plots;
create policy "world_plots_admin_write" on public.world_plots for all
  using (public.is_world_admin()) with check (public.is_world_admin());

drop policy if exists "world_requests_select" on public.world_placement_requests;
create policy "world_requests_select" on public.world_placement_requests for select
  using (auth.uid() = developer_id or public.is_world_admin());

drop policy if exists "world_requests_insert_own" on public.world_placement_requests;
create policy "world_requests_insert_own" on public.world_placement_requests for insert
  with check (
    auth.uid() = developer_id
    and public.is_project_owner(project_id)
  );

drop policy if exists "world_requests_admin_update" on public.world_placement_requests;
create policy "world_requests_admin_update" on public.world_placement_requests for update
  using (public.is_world_admin()) with check (public.is_world_admin());

drop policy if exists "world_houses_select_public_or_owner" on public.world_houses;
create policy "world_houses_select_public_or_owner" on public.world_houses for select
  using (
    (
      status = 'published'
      and exists (
        select 1 from public.projects p
        where p.id = world_houses.project_id
          and p.visibility = 'public'
          and p.status = 'published'
      )
    )
    or auth.uid() = owner_id
    or public.is_world_admin()
  );

drop policy if exists "world_houses_owner_or_admin_write" on public.world_houses;
create policy "world_houses_owner_or_admin_write" on public.world_houses for all
  using (auth.uid() = owner_id or public.is_world_admin())
  with check (auth.uid() = owner_id or public.is_world_admin());

drop policy if exists "world_history_select" on public.world_publish_history;
create policy "world_history_select" on public.world_publish_history for select
  using (auth.uid() = actor_id or public.is_world_admin());

-- 9. Grants
grant select on table public.world_configs, public.world_plots, public.world_houses to anon;
grant select on table public.world_configs, public.world_plots, public.world_houses, public.world_publish_history to authenticated;
grant select, insert, update on table public.world_placement_requests to authenticated;
grant insert, update, delete on table public.world_houses to authenticated;
grant all on table public.world_configs, public.world_plots, public.world_placement_requests, public.world_houses, public.world_publish_history to service_role;
