create table public.directorate_forms_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  directorate_code text not null check (directorate_code ~ '^[A-Z0-9][A-Z0-9-]{0,39}$')
);

alter table public.directorate_forms_staff enable row level security;
revoke all on public.directorate_forms_staff from public, anon, authenticated;
grant select on public.directorate_forms_staff to authenticated;

create policy directorate_forms_staff_self on public.directorate_forms_staff
  for select to authenticated using (user_id = (select auth.uid()));

create policy directorate_forms_employee_download on storage.objects
  for select to authenticated using (
    bucket_id = 'directorate-supply-forms' and exists (
      select 1 from public.directorate_forms_staff staff
      where staff.user_id = (select auth.uid())
        and staff.directorate_code = (storage.foldername(name))[1]
    )
  );
