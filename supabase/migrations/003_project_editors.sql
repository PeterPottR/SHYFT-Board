-- SHYFT Board: editor sharing. Run once in the Supabase SQL editor (after 001 and 002).
-- The owner of a project (the owner of its `projects` row) can add other accounts as editors. Editors read and
-- write every record of that project, see its images, and get its realtime changes, exactly like the owner.
-- Only the owner manages who has access and the view-only link.

create table if not exists public.project_members (
  project_id  text        not null,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  role        text        not null default 'editor' check (role = 'editor'),
  added_by    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists project_members_user_idx on public.project_members (user_id);
alter table public.project_members enable row level security;
revoke all on public.project_members from anon;
grant select, insert, delete on public.project_members to authenticated;

-- Helpers run as the definer so the board_records policies can look at board_records without recursing.
create or replace function public.is_project_owner(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from board_records where collection = 'projects' and id = p and owner = auth.uid());
$$;

create or replace function public.can_edit_project(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_project_owner(p)
      or exists (select 1 from project_members where project_id = p and user_id = auth.uid());
$$;

create or replace function public.project_exists(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from board_records where collection = 'projects' and id = p);
$$;

-- Accounts the current user shares a project with, either way: their image folders become readable.
create or replace function public.collaborator_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.owner from project_members m
    join board_records p on p.collection = 'projects' and p.id = m.project_id
   where m.user_id = auth.uid()
  union
  select m.user_id from project_members m
    join board_records p on p.collection = 'projects' and p.id = m.project_id
   where p.owner = auth.uid()
  union
  select o.user_id from project_members m
    join project_members o on o.project_id = m.project_id
   where m.user_id = auth.uid() and o.user_id <> auth.uid();
$$;

-- Accounts to pick from in the share panel (an internal team app: every signed-in user sees the others' emails).
create or replace function public.share_accounts() returns table (id uuid, email text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, u.email::text from auth.users u
   where auth.uid() is not null and u.id <> auth.uid() and u.email is not null
   order by u.email;
$$;

-- A project's editors with their emails: for its owner, and for the editors themselves.
create or replace function public.project_editors(p text) returns table (user_id uuid, email text)
language sql stable security definer set search_path = public, auth as $$
  select m.user_id, u.email::text from project_members m
    join auth.users u on u.id = m.user_id
   where m.project_id = p and public.can_edit_project(p)
   order by u.email;
$$;

revoke all on function public.is_project_owner(text), public.can_edit_project(text), public.project_exists(text),
  public.collaborator_ids(), public.share_accounts(), public.project_editors(text) from public, anon;
grant execute on function public.is_project_owner(text), public.can_edit_project(text), public.project_exists(text),
  public.collaborator_ids(), public.share_accounts(), public.project_editors(text) to authenticated;

drop policy if exists "member list" on public.project_members;
drop policy if exists "owner adds editors" on public.project_members;
drop policy if exists "owner or self removes" on public.project_members;
create policy "member list" on public.project_members for select to authenticated
  using (user_id = auth.uid() or public.is_project_owner(project_id));
create policy "owner adds editors" on public.project_members for insert to authenticated
  with check (public.is_project_owner(project_id) and user_id <> auth.uid() and added_by = auth.uid());
create policy "owner or self removes" on public.project_members for delete to authenticated
  using (public.is_project_owner(project_id) or user_id = auth.uid());

-- board_records: owner-only (001) becomes owner-or-editor of the project.
drop policy if exists "owner reads"   on public.board_records;
drop policy if exists "owner inserts" on public.board_records;
drop policy if exists "owner updates" on public.board_records;
drop policy if exists "members read"   on public.board_records;
drop policy if exists "members insert" on public.board_records;
drop policy if exists "members update" on public.board_records;

-- Project rows follow project access (an editor who is removed loses even the cards they made); only global rows
-- (gear profiles, project_id null) are per owner. Own rows of a project that does not exist yet stay readable:
-- a new project's first upsert checks its rows before its project row is visible.
create policy "members read" on public.board_records for select to authenticated
  using (
    (project_id is null and owner = auth.uid())
    or (project_id is not null and public.can_edit_project(project_id))
    or (owner = auth.uid() and not public.project_exists(project_id))
  );

-- New rows are always the writer's own. They may go into a project the writer can edit, or into a project that
-- does not exist yet (a new project's first save inserts the project and its records in one statement, which
-- cannot see its own project row). Upserts check this on every proposed row, then the update policy on conflict.
create policy "members insert" on public.board_records for insert to authenticated
  with check (
    owner = auth.uid() and (
      project_id is null
      or (collection = 'projects' and project_id = id)
      or public.can_edit_project(project_id)
      or not public.project_exists(project_id)
    )
  );

create policy "members update" on public.board_records for update to authenticated
  using (owner = auth.uid() or (project_id is not null and public.can_edit_project(project_id)))
  with check (
    (project_id is null and owner = auth.uid())
    or (project_id is not null and public.can_edit_project(project_id))
  );
-- "owner deletes" (hard delete) stays owner-only; the app only soft-deletes.

-- Nobody rewrites a row's owner (an editor could otherwise upsert `owner` onto a project and take it over).
-- Upserts send every column but owner, so updating these is enough.
revoke update on public.board_records from authenticated;
grant update (collection, id, project_id, data, deleted, client_id, updated_at) on public.board_records to authenticated;

-- Images: collaborators read each other's folders (an editor's uploads live in the editor's folder).
drop policy if exists "board assets collaborator read" on storage.objects;
create policy "board assets collaborator read" on storage.objects for select to authenticated
  using (
    bucket_id = 'board-assets'
    and (storage.foldername(name))[1] in (select c::text from public.collaborator_ids() c)
  );
