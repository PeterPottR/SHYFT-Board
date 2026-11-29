-- SHYFT Board: view-only share links. Run once in the Supabase SQL editor (after 001).
-- A share is a snapshot (board.json + images) in the PUBLIC bucket "board-shares" under an unguessable token.
-- Anyone with the link can read it; only the owner of the token can write or delete it. The private board data
-- (board_records, board-assets) is never exposed.

create table if not exists public.board_shares (
  token       text        primary key check (token ~ '^[A-Za-z0-9]{20,64}$'),
  owner       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  text        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.board_shares enable row level security;
revoke all on public.board_shares from anon;
grant select, insert, update, delete on public.board_shares to authenticated;
drop policy if exists "owner manages shares" on public.board_shares;
create policy "owner manages shares" on public.board_shares for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- Public bucket: objects are readable by URL; listing and writes are owner-only via the policies below.
insert into storage.buckets (id, name, public) values ('board-shares', 'board-shares', true)
on conflict (id) do update set public = true;

drop policy if exists "share owner read"   on storage.objects;
drop policy if exists "share owner write"  on storage.objects;
drop policy if exists "share owner update" on storage.objects;
drop policy if exists "share owner delete" on storage.objects;
create policy "share owner read" on storage.objects for select to authenticated
  using (bucket_id = 'board-shares' and exists (select 1 from public.board_shares s where s.token = (storage.foldername(name))[1] and s.owner = auth.uid()));
create policy "share owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'board-shares' and exists (select 1 from public.board_shares s where s.token = (storage.foldername(name))[1] and s.owner = auth.uid()));
create policy "share owner update" on storage.objects for update to authenticated
  using (bucket_id = 'board-shares' and exists (select 1 from public.board_shares s where s.token = (storage.foldername(name))[1] and s.owner = auth.uid()))
  with check (bucket_id = 'board-shares' and exists (select 1 from public.board_shares s where s.token = (storage.foldername(name))[1] and s.owner = auth.uid()));
create policy "share owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'board-shares' and exists (select 1 from public.board_shares s where s.token = (storage.foldername(name))[1] and s.owner = auth.uid()));
