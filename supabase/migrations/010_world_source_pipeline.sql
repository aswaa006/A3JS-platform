-- A3JS Platform — Migration 010: GitHub Source Code Integration for Open World
-- Forward-only, idempotent. Do not apply to production without review.

alter table public.world_placement_requests
  add column if not exists repo_full_name text,
  add column if not exists commit_sha text,
  add column if not exists entry_path text not null default 'a3js-world/entry.ts',
  add column if not exists build_status text not null default 'pending' check (
    build_status in (
      'pending',
      'source_retrieving',
      'source_retrieved',
      'validation_failed',
      'building_module',
      'build_failed',
      'ready_to_publish',
      'published',
      'runtime_failed'
    )
  ),
  add column if not exists build_error text;

alter table public.world_houses
  add column if not exists repo_full_name text,
  add column if not exists commit_sha text,
  add column if not exists entry_path text not null default 'a3js-world/entry.ts',
  add column if not exists prepared_module_path text,
  add column if not exists prepared_module_code text,
  add column if not exists prepared_module_hash text,
  add column if not exists prepared_module_bytes integer,
  add column if not exists build_status text not null default 'published' check (
    build_status in (
      'pending',
      'source_retrieving',
      'source_retrieved',
      'validation_failed',
      'building_module',
      'build_failed',
      'ready_to_publish',
      'published',
      'runtime_failed'
    )
  ),
  add column if not exists build_error text,
  add column if not exists previous_module_code text,
  add column if not exists previous_commit_sha text;
