-- Settings sync for DRISHO v2 (theme, auto-switch, reduced motion, export header)

create table if not exists user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  settings jsonb not null,
  updated_at timestamptz not null default now()
);

alter table user_settings enable row level security;

create policy own_user_settings on user_settings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

