insert into storage.buckets (id, name, public)
values ('directorate-supply-forms','directorate-supply-forms',false);

create policy directorate_supply_forms_read on storage.objects
for select to authenticated using (
  bucket_id = 'directorate-supply-forms' and exists (
    select 1 from public.directorate_staff s
    where s.user_id = (select auth.uid()) and s.duty = 'head'
      and s.directorate_code = (storage.foldername(name))[1]
  )
);

create policy directorate_supply_forms_upload on storage.objects
for insert to authenticated with check (
  bucket_id = 'directorate-supply-forms' and array_length(storage.foldername(name),1) = 1
  and storage.extension(name) = 'doc' and exists (
    select 1 from public.directorate_staff s
    where s.user_id = (select auth.uid()) and s.duty = 'head'
      and s.directorate_code = (storage.foldername(name))[1]
  )
);
