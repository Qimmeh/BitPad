create table if not exists public.folder_deletions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  folder_id text not null,
  deleted_at timestamptz not null default now(),
  primary key (owner_id, folder_id)
);

alter table public.folder_deletions enable row level security;
revoke all on public.folder_deletions from anon, public;
grant select, insert, update, delete on public.folder_deletions to authenticated;

drop policy if exists "Users manage their own folder deletions" on public.folder_deletions;
create policy "Users manage their own folder deletions" on public.folder_deletions
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create index if not exists folder_deletions_owner_deleted_idx
  on public.folder_deletions(owner_id, deleted_at desc);
