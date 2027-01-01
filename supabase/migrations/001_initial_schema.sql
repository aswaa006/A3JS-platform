-- A3JS Platform — Milestone 3 Initial Schema & Row Level Security
-- Safe to run in Supabase SQL Editor or via `supabase db push`.

create extension if not exists "pgcrypto";

-- 1. Developer Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9][a-z0-9_-]{1,38}$'),
  display_name text not null default '',
  avatar_url text,
  bio text not null default '',
  github_username text,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Projects (metadata only; source remains in developer's GitHub/local workspace)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text not null default '',
  project_type text not null default 'room' check (
    project_type in ('object', 'character', 'room', 'interior', 'architecture', 'environment', 'other')
  ),
  visibility text not null default 'private' check (visibility in ('public', 'private', 'unlisted')),
  status text not null default 'draft' check (status in ('draft', 'active', 'published', 'archived')),
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create index if not exists idx_projects_owner_id on public.projects(owner_id);
create index if not exists idx_projects_visibility on public.projects(visibility);

-- 3. Project Members (collaboration foundation)
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner', 'editor', 'viewer')),
  invitation_status text not null default 'accepted' check (invitation_status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists idx_project_members_user_id on public.project_members(user_id);

-- 4. Future-facing tables (Milestone 4–6 metadata placeholders; no plaintext tokens)
create table if not exists public.github_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  github_account_id bigint,
  installation_id bigint,
  connection_status text not null default 'disconnected' check (connection_status in ('disconnected', 'pending', 'connected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deployments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  deployment_url text,
  deployment_status text not null default 'queued' check (deployment_status in ('queued', 'building', 'ready', 'failed')),
  published_commit_sha text,
  created_at timestamptz not null default now()
);

create table if not exists public.component_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  component_id text not null,
  source_repository text not null default '',
  submission_status text not null default 'pending' check (submission_status in ('pending', 'validating', 'pr_opened', 'approved', 'rejected')),
  pull_request_url text,
  created_at timestamptz not null default now()
);

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

-- Auto-create profile row on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  candidate_username text;
begin
  base_username := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'dev'), '[^a-z0-9_-]', '', 'g'));
  if char_length(base_username) < 2 then
    base_username := 'dev';
  end if;
  candidate_username := left(base_username, 28) || '-' || substr(replace(new.id::text, '-', ''), 1, 6);

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    candidate_username,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ==========================================
-- ROW LEVEL SECURITY (RLS)
-- ==========================================

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.github_connections enable row level security;
alter table public.deployments enable row level security;
alter table public.component_submissions enable row level security;

-- Profiles: public read (non-sensitive fields), self-only insert/update
drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public"
  on public.profiles for select
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Projects: owner full access; members read/edit by role; public readable by all;
-- unlisted readable via direct project lookup (excluded from public gallery queries)
drop policy if exists "projects_select_policy" on public.projects;
create policy "projects_select_policy"
  on public.projects for select
  using (
    visibility in ('public', 'unlisted')
    or auth.uid() = owner_id
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = projects.id
        and pm.user_id = auth.uid()
        and pm.invitation_status = 'accepted'
    )
  );

drop policy if exists "projects_insert_owner_only" on public.projects;
create policy "projects_insert_owner_only"
  on public.projects for insert
  with check (auth.uid() = owner_id);

drop policy if exists "projects_update_owner_or_editor" on public.projects;
create policy "projects_update_owner_or_editor"
  on public.projects for update
  using (
    auth.uid() = owner_id
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = projects.id
        and pm.user_id = auth.uid()
        and pm.invitation_status = 'accepted'
        and pm.role in ('owner', 'editor')
    )
  )
  with check (
    auth.uid() = owner_id
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = projects.id
        and pm.user_id = auth.uid()
        and pm.invitation_status = 'accepted'
        and pm.role in ('owner', 'editor')
    )
  );

drop policy if exists "projects_delete_owner_only" on public.projects;
create policy "projects_delete_owner_only"
  on public.projects for delete
  using (auth.uid() = owner_id);

-- Project Members: only project owner can manage membership; members can view their own membership
drop policy if exists "project_members_select" on public.project_members;
create policy "project_members_select"
  on public.project_members for select
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.projects p
      where p.id = project_members.project_id and p.owner_id = auth.uid()
    )
  );

drop policy if exists "project_members_manage_owner_only" on public.project_members;
create policy "project_members_manage_owner_only"
  on public.project_members for all
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_members.project_id and p.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = project_members.project_id and p.owner_id = auth.uid()
    )
  );

-- GitHub connections: strictly self-only
drop policy if exists "github_connections_self" on public.github_connections;
create policy "github_connections_self"
  on public.github_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Deployments: readable if project is readable, writable only by project owner
drop policy if exists "deployments_select" on public.deployments;
create policy "deployments_select"
  on public.deployments for select
  using (
    exists (
      select 1 from public.projects p
      where p.id = deployments.project_id
        and (p.visibility in ('public', 'unlisted') or p.owner_id = auth.uid())
    )
  );

drop policy if exists "deployments_owner_write" on public.deployments;
create policy "deployments_owner_write"
  on public.deployments for all
  using (
    exists (
      select 1 from public.projects p
      where p.id = deployments.project_id and p.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = deployments.project_id and p.owner_id = auth.uid()
    )
  );

-- Component submissions: self-only or approved
drop policy if exists "component_submissions_select" on public.component_submissions;
create policy "component_submissions_select"
  on public.component_submissions for select
  using (auth.uid() = user_id or submission_status = 'approved');

drop policy if exists "component_submissions_insert_self" on public.component_submissions;
create policy "component_submissions_insert_self"
  on public.component_submissions for insert
  with check (auth.uid() = user_id);
