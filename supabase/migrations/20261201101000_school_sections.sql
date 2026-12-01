create table public.school_section_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sections text[] not null default '{}',
  check (array_position(sections, null) is null),
  check (sections <@ array['finance', 'timetable', 'exams', 'settings', 'ajyal']::text[])
);

alter table public.school_section_access enable row level security;
revoke all on public.school_section_access from public, anon, authenticated;
grant select, insert, update on public.school_section_access to authenticated;

create policy school_sections_read on public.school_section_access
  for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role((select auth.uid()), 'admin'));

create policy school_sections_insert on public.school_section_access
  for insert to authenticated
  with check (public.has_role((select auth.uid()), 'admin') and public.has_role(user_id, 'school'));

create policy school_sections_update on public.school_section_access
  for update to authenticated
  using (public.has_role((select auth.uid()), 'admin') and public.has_role(user_id, 'school'))
  with check (public.has_role((select auth.uid()), 'admin') and public.has_role(user_id, 'school'));
