-- A3JS Platform — Fix RLS infinite recursion between projects and project_members

create or replace function public.is_project_owner(p_project_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.projects
    where id = p_project_id and owner_id = auth.uid()
  );
$$;

create or replace function public.is_accepted_project_member(
  p_project_id uuid,
  p_roles text[] default array['owner', 'editor', 'viewer']
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id
      and user_id = auth.uid()
      and invitation_status = 'accepted'
      and role = any(p_roles)
  );
$$;

drop policy if exists "projects_select_policy" on public.projects;
create policy "projects_select_policy"
  on public.projects for select
  using (
    visibility = 'public'
    or auth.uid() = owner_id
    or public.is_accepted_project_member(id)
  );

drop policy if exists "projects_update_owner_or_editor" on public.projects;
create policy "projects_update_owner_or_editor"
  on public.projects for update
  using (
    auth.uid() = owner_id
    or public.is_accepted_project_member(id, array['owner', 'editor'])
  )
  with check (
    auth.uid() = owner_id
    or public.is_accepted_project_member(id, array['owner', 'editor'])
  );

drop policy if exists "project_members_select" on public.project_members;
create policy "project_members_select"
  on public.project_members for select
  using (
    auth.uid() = user_id
    or public.is_project_owner(project_id)
  );

drop policy if exists "project_members_manage_owner_only" on public.project_members;
create policy "project_members_manage_owner_only"
  on public.project_members for all
  using (public.is_project_owner(project_id))
  with check (public.is_project_owner(project_id));
