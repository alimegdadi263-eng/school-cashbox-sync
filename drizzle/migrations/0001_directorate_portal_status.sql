create table public.directorate_portal_status (
  id integer primary key check (id = 1),
  enabled boolean not null default true
);

insert into public.directorate_portal_status (id) values (1);
alter table public.directorate_portal_status enable row level security;
revoke all on public.directorate_portal_status from public, anon, authenticated;
grant select on public.directorate_portal_status to anon, authenticated;
grant update (enabled) on public.directorate_portal_status to authenticated;

create policy directorate_portal_status_read on public.directorate_portal_status
  for select to anon, authenticated using (id = 1);

create policy directorate_portal_status_manage on public.directorate_portal_status
  for update to authenticated using (
    id = 1 and public.has_role((select auth.uid()), 'admin')
    and ((select auth.jwt()) -> 'app_metadata' ->> 'inventory_directorate') is distinct from 'true'
  ) with check (id = 1);
