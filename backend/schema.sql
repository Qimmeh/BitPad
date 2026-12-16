-- Run in Supabase SQL Editor. Legacy anonymous rows are retained in a locked archive.
do $$ begin
  if to_regclass('public.notes') is not null and not exists (
    select 1 from information_schema.columns where table_schema='public' and table_name='notes' and column_name='owner_id'
  ) then
    alter table public.notes rename to notes_legacy_unowned;
    alter table public.notes_legacy_unowned enable row level security;
    revoke all on public.notes_legacy_unowned from anon, authenticated, public;
  end if;
  if to_regclass('public.folders') is not null and not exists (
    select 1 from information_schema.columns where table_schema='public' and table_name='folders' and column_name='owner_id'
  ) then
    alter table public.folders rename to folders_legacy_unowned;
    alter table public.folders_legacy_unowned enable row level security;
    revoke all on public.folders_legacy_unowned from anon, authenticated, public;
  end if;
end $$;

-- Every active sync row belongs to exactly one authenticated user.
create table if not exists public.folders (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled Folder',
  color text not null default '#FFD700',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create table if not exists public.notes (
  id text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled',
  strokes jsonb not null default '[]'::jsonb,
  texts jsonb not null default '[]'::jsonb,
  folder_id text,
  paper_style text,
  page_count integer,
  page_backgrounds jsonb,
  attachment jsonb,
  images jsonb,
  revision bigint not null default 1,
  content_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

-- Account-scoped tombstones keep a deleted note from returning when another
-- device later syncs an older local copy of that note.
create table if not exists public.note_deletions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  note_id text not null,
  deleted_at timestamptz not null default now(),
  primary key (owner_id, note_id)
);

-- Folder tombstones prevent deleted folders from returning on another device.
create table if not exists public.folder_deletions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  folder_id text not null,
  deleted_at timestamptz not null default now(),
  primary key (owner_id, folder_id)
);

-- Keep existing workspaces compatible with imported course documents.
alter table public.notes add column if not exists page_backgrounds jsonb;
alter table public.notes add column if not exists attachment jsonb;
alter table public.notes add column if not exists images jsonb;
alter table public.notes add column if not exists revision bigint not null default 1;
alter table public.notes add column if not exists content_hash text;

-- The database clock and revision are authoritative; browser clocks can differ.
create or replace function public.bump_note_sync_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
  else
    new.revision := greatest(coalesce(new.revision, 1), 1);
  end if;
  return new;
end;
$$;
drop trigger if exists notes_sync_revision on public.notes;
create trigger notes_sync_revision before insert or update on public.notes
for each row execute function public.bump_note_sync_revision();

-- Enable owner-filtered Postgres Changes for cross-device refresh.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notes') then
    alter publication supabase_realtime add table public.notes;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='note_deletions') then
    alter publication supabase_realtime add table public.note_deletions;
  end if;
end $$;

alter table public.notes enable row level security;
alter table public.folders enable row level security;
alter table public.note_deletions enable row level security;
alter table public.folder_deletions enable row level security;
revoke all on public.notes, public.folders, public.note_deletions from anon, public;
grant select, insert, update, delete on public.notes, public.folders, public.note_deletions, public.folder_deletions to authenticated;

drop policy if exists "Users manage their own notes" on public.notes;
create policy "Users manage their own notes" on public.notes
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users manage their own note deletions" on public.note_deletions;
create policy "Users manage their own note deletions" on public.note_deletions
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users manage their own folder deletions" on public.folder_deletions;
create policy "Users manage their own folder deletions" on public.folder_deletions
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users manage their own folders" on public.folders;
create policy "Users manage their own folders" on public.folders
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- One private AI configuration per account. The API key is required on each
-- device to call the user's OpenRouter account directly from the client.
create table if not exists public.user_ai_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  api_key text not null default '',
  model text not null default 'nvidia/nemotron-3-nano-30b-a3b:free',
  quick_actions jsonb not null default '[]'::jsonb check (jsonb_typeof(quick_actions) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.user_ai_settings enable row level security;
revoke all on public.user_ai_settings from anon, public;
grant select, insert, update, delete on public.user_ai_settings to authenticated;

drop policy if exists "Users manage their own AI settings" on public.user_ai_settings;
create policy "Users manage their own AI settings" on public.user_ai_settings
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Keep each authenticated user's AI conversation with the matching note.
create table if not exists public.ai_chat_histories (
  owner_id uuid not null references auth.users(id) on delete cascade,
  note_id text not null,
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (owner_id, note_id)
);

alter table public.ai_chat_histories enable row level security;
revoke all on public.ai_chat_histories from anon, public;
grant select, insert, update, delete on public.ai_chat_histories to authenticated;

drop policy if exists "Users manage their own AI chat histories" on public.ai_chat_histories;
create policy "Users manage their own AI chat histories" on public.ai_chat_histories
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create index if not exists notes_owner_updated_idx on public.notes(owner_id, updated_at desc);
create index if not exists folders_owner_updated_idx on public.folders(owner_id, updated_at desc);
create index if not exists note_deletions_owner_deleted_idx on public.note_deletions(owner_id, deleted_at desc);
create index if not exists folder_deletions_owner_deleted_idx on public.folder_deletions(owner_id, deleted_at desc);
