-- TEKKERSUP cloud schema. Run once in the Supabase SQL editor (Dashboard > SQL Editor > New query).
-- Safe to re-run.

-- One row per training session. `data` holds the whole session in the shared wire format
-- (see src/lib/analyzer.ts SessionRecord). Deleting a session sets deleted_at so other devices remove it too.
create table if not exists public.sessions (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  started_at timestamptz,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- One row per player: settings and the current AI weekly plan. Last write wins, by updated_at.
create table if not exists public.profiles (
  user_id    uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  settings   jsonb       not null default '{}'::jsonb,
  plan       jsonb,
  updated_at timestamptz not null default now()
);

-- Row-level security: a signed-in player can only see and change their own rows.
alter table public.sessions enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "Players manage their own sessions" on public.sessions;
create policy "Players manage their own sessions" on public.sessions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Players manage their own profile" on public.profiles;
create policy "Players manage their own profile" on public.profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists sessions_user_started on public.sessions (user_id, started_at desc);
