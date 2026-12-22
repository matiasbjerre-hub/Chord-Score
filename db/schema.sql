-- Database: chord_score i Neon-projektet vip-list-db. Appen logger ind med rollen chord_app,
-- som kun kan læse og skrive rækker i disse tabeller.
create table if not exists app_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  created_at timestamptz not null default now()
);

-- Én række pr. gemt ting, så to enheder kan gemme hver sin ting uden at overskrive hinanden.
create table if not exists user_items (
  user_id uuid not null references app_users(id) on delete cascade,
  kind text not null check (kind in ('favorite', 'override', 'upload')),
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, key)
);
