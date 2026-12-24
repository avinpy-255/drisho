-- Initial schema for Script app (v1)
-- Run in Supabase SQL editor or via Supabase CLI

create table if not exists scripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users,
  title text not null default 'Untitled',
  content jsonb not null,
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists versions (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references scripts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users,
  content jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists dictionary (
  user_id uuid not null default auth.uid() references auth.users,
  roman text not null,
  bengali text not null,
  uses int not null default 1,
  primary key (user_id, roman, bengali)
);

alter table scripts enable row level security;
alter table versions enable row level security;
alter table dictionary enable row level security;

create policy own_scripts on scripts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_versions on versions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_dictionary on dictionary for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists idx_scripts_user_updated on scripts (user_id, updated_at desc);
create index if not exists idx_versions_script_created on versions (script_id, created_at desc);

