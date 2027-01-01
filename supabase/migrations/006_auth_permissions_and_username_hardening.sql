-- A3JS Platform — Migration 006: Auth Permissions & Username Hardening
-- Forward-only, idempotent. Preserves existing users, profiles, projects, memberships,
-- GitHub integration, and all RLS policies.

-- 1. Revoke unnecessary DDL/destructive table privileges from API roles (least privilege)
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- 2. Ensure webhook delivery log remains inaccessible to anon/authenticated and accessible to service_role
revoke all on table public.github_webhook_deliveries from anon, authenticated;
grant select, insert, update, delete on table public.github_webhook_deliveries to service_role;

-- 3. Preserve minimum required grants on public.profiles (RLS remains the row authority)
grant select on table public.profiles to anon;
grant select, insert, update on table public.profiles to authenticated;

-- 4. Ensure unique username constraint (race-safe DB-level enforcement)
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

-- 5. Ensure handle_new_user() uses the chosen username verbatim without UUID suffixes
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
    coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'), 80), ''), final_username)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
