create table public.school_supply_form_deliveries (
  school_code text not null references public.inventory_schools(code) on delete cascade,
  object_path text not null,
  sent_at timestamptz not null default now(),
  primary key (school_code, object_path)
);

alter table public.school_supply_form_deliveries enable row level security;
revoke all on public.school_supply_form_deliveries from public, anon, authenticated;
grant select on public.school_supply_form_deliveries to authenticated;

create policy school_supply_form_delivery_read on public.school_supply_form_deliveries
for select to authenticated using (
  exists (select 1 from public.inventory_members member
    join public.inventory_schools school on school.code = member.school_code
    where member.user_id = (select auth.uid())
      and member.school_code = school_supply_form_deliveries.school_code
      and school.directorate_code = split_part(school_supply_form_deliveries.object_path, '/', 1))
);

create policy school_supply_form_object_read on storage.objects
for select to authenticated using (
  bucket_id = 'directorate-supply-forms'
  and exists (
    select 1 from public.school_supply_form_deliveries delivery
    where delivery.object_path = storage.objects.name
  )
);

create function public.send_directorate_supply_form(p_filename text, p_school text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  staff public.directorate_staff%rowtype;
  path text;
  delivered integer;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() and duty = 'head' for share;
  if not found then raise exception 'Form sending access denied' using errcode = '42501'; end if;
  if p_filename is null or p_filename !~ '^QF72-4-[0-9]+(-alternate)?[.]doc$' then
    raise exception 'Invalid form file' using errcode = '22023';
  end if;
  path := staff.directorate_code || '/' || p_filename;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'directorate-supply-forms' and o.name = path) then
    raise exception 'Form unavailable' using errcode = '22023';
  end if;
  if p_school is not null and not exists (
    select 1 from public.inventory_schools s where s.code = p_school and s.directorate_code = staff.directorate_code
  ) then raise exception 'School unavailable' using errcode = '42501'; end if;
  insert into public.school_supply_form_deliveries (school_code, object_path)
    select s.code, path from public.inventory_schools s where s.directorate_code = staff.directorate_code
      and (p_school is null or s.code = p_school)
    on conflict do nothing;
  get diagnostics delivered = row_count;
  return delivered;
end;
$$;
revoke all on function public.send_directorate_supply_form(text, text) from public, anon;
grant execute on function public.send_directorate_supply_form(text, text) to authenticated;
