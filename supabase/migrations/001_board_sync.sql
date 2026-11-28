-- SHYFT Board: cloud sync + realtime. Run once in the Supabase SQL editor.
-- One generic table mirrors the client DocState: (collection, id) → record JSON.
-- Deletes are soft (deleted = true) so they arrive as realtime UPDATEs that the project_id filter can match.

create table if not exists public.board_records (
  collection  text        not null,
  id          text        not null,
  project_id  text,                                   -- null only for global gear profiles
  owner       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb       not null,
  deleted     boolean     not null default false,
  client_id   text,                                   -- writer tab, so clients can ignore their own echoes
  updated_at  timestamptz not null default now(),
  primary key (collection, id)
);

create index if not exists board_records_project_idx on public.board_records (owner, project_id) where not deleted;

alter table public.board_records enable row level security;

-- The Data API does not expose new tables automatically: grant only what signed-in users need (never anon).
revoke all on public.board_records from anon;
grant select, insert, update, delete on public.board_records to authenticated;

drop policy if exists "owner reads"   on public.board_records;
drop policy if exists "owner inserts" on public.board_records;
drop policy if exists "owner updates" on public.board_records;
drop policy if exists "owner deletes" on public.board_records;
create policy "owner reads"   on public.board_records for select to authenticated using (owner = auth.uid());
create policy "owner inserts" on public.board_records for insert to authenticated with check (owner = auth.uid());
create policy "owner updates" on public.board_records for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "owner deletes" on public.board_records for delete to authenticated using (owner = auth.uid());

-- Realtime: stream row changes (RLS still applies per subscriber).
do $$ begin
  alter publication supabase_realtime add table public.board_records;
exception when duplicate_object then null; end $$;

-- Images: private bucket, every object lives under "<user id>/".
insert into storage.buckets (id, name, public) values ('board-assets', 'board-assets', false)
on conflict (id) do nothing;

drop policy if exists "board assets owner read"   on storage.objects;
drop policy if exists "board assets owner write"  on storage.objects;
drop policy if exists "board assets owner delete" on storage.objects;
drop policy if exists "board assets owner update" on storage.objects;
create policy "board assets owner read" on storage.objects for select to authenticated
  using (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "board assets owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "board assets owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "board assets owner update" on storage.objects for update to authenticated
  using (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text);
