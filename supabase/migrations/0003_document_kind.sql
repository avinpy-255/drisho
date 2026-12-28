-- Add document kind ('screenplay' | 'story') to scripts table
-- Existing rows default to 'screenplay'. Row-level security remains unchanged.

alter table scripts
  add column if not exists kind text not null default 'screenplay'
  check (kind in ('screenplay', 'story'));

create index if not exists idx_scripts_user_kind_updated
  on scripts (user_id, kind, updated_at desc);
