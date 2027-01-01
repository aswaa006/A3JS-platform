-- A3JS Platform — Forward-Only Migration 005: Username-Only Developer Authentication
-- Preserves all existing profiles, auth.users, projects, project_members, foreign keys, and RLS policies.
-- Do not modify 001_initial_schema.sql directly.

-- 1. Ensure profiles.username uniqueness constraint exists (idempotent)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'u'
      and conname = 'profiles_username_key'
  ) then
    alter table public.profiles add constraint profiles_username_key unique (username);
  end if;
end $$;

-- 2. Update handle_new_user() trigger so trusted registration usernames are used verbatim
--    without appending UUID suffixes, while still supporting legacy/admin signups safely.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_username text;
  fallback_base text;
  final_username text;
begin
  requested_username := lower(trim(coalesce(new.raw_user_meta_data->>'username', '')));

  if requested_username ~ '^[a-z0-9][a-z0-9_-]{2,38}$' then
    final_username := requested_username;
  else
    fallback_base := lower(regexp_replace(coalesce(split_part(new.email, '@', 1), 'dev'), '[^a-z0-9_-]', '', 'g'));
    if char_length(fallback_base) < 2 then
      fallback_base := 'dev';
    end if;
    final_username := left(fallback_base, 28) || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    final_username,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), final_username)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
