-- Snapshot of On-Deck Sprint Backlog cards that include the required Trello member.
-- The Sprint Backlogs page reads this table, and Fetch Backlogs replaces the snapshot.

create table if not exists public.sprint_backlog_list (
  id uuid primary key default gen_random_uuid(),
  trello_card_id text not null,
  trello_board_id text,
  trello_list_name text not null,
  title text not null,
  description text not null default '',
  story_points double precision not null default 0,
  project text not null default 'General',
  assigned_to uuid references public.members(id) on delete set null,
  developer text,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sprint_backlog_list_trello_card_id_key unique (trello_card_id)
);

create index if not exists sprint_backlog_list_list_name_idx
on public.sprint_backlog_list (trello_list_name);

create index if not exists sprint_backlog_list_assigned_to_idx
on public.sprint_backlog_list (assigned_to);

create or replace function public.set_sprint_backlog_list_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_sprint_backlog_list_updated_at
on public.sprint_backlog_list;

create trigger set_sprint_backlog_list_updated_at
before update on public.sprint_backlog_list
for each row
execute function public.set_sprint_backlog_list_updated_at();

do $$
declare
  tbl text := 'sprint_backlog_list';
begin
  execute format('alter table public.%I enable row level security', tbl);
  execute format('grant select, insert, update, delete on public.%I to anon, authenticated', tbl);

  execute format('drop policy if exists "Authenticated can select" on public.%I', tbl);
  execute format('drop policy if exists "Authenticated can insert" on public.%I', tbl);
  execute format('drop policy if exists "Authenticated can update" on public.%I', tbl);
  execute format('drop policy if exists "Authenticated can delete" on public.%I', tbl);
  execute format('drop policy if exists "Anon can select" on public.%I', tbl);
  execute format('drop policy if exists "Anon can insert" on public.%I', tbl);
  execute format('drop policy if exists "Anon can update" on public.%I', tbl);
  execute format('drop policy if exists "Anon can delete" on public.%I', tbl);

  execute format('create policy "Authenticated can select" on public.%I for select to authenticated using (true)', tbl);
  execute format('create policy "Authenticated can insert" on public.%I for insert to authenticated with check (true)', tbl);
  execute format('create policy "Authenticated can update" on public.%I for update to authenticated using (true) with check (true)', tbl);
  execute format('create policy "Authenticated can delete" on public.%I for delete to authenticated using (true)', tbl);
  execute format('create policy "Anon can select" on public.%I for select to anon using (true)', tbl);
  execute format('create policy "Anon can insert" on public.%I for insert to anon with check (true)', tbl);
  execute format('create policy "Anon can update" on public.%I for update to anon using (true) with check (true)', tbl);
  execute format('create policy "Anon can delete" on public.%I for delete to anon using (true)', tbl);
end $$;
