alter table public.inventory_reports drop constraint inventory_reports_kind_check;
alter table public.inventory_reports add constraint inventory_reports_kind_check
  check (kind in ('inventory','feedback','request','reply','school_message','directorate_message','school_register','library_register'));

create index inventory_reports_latest_library on public.inventory_reports(school_code,created_at desc,id desc)
  where kind = 'library_register';

create policy library_register_role_scope on public.inventory_reports as restrictive for select to authenticated
using (kind <> 'library_register' or exists (
  select 1 from public.inventory_members m where m.user_id = (select auth.uid()) and m.school_code = inventory_reports.school_code
) or exists (
  select 1 from public.inventory_schools sc join public.directorate_staff s on s.directorate_code = sc.directorate_code
  where sc.code = inventory_reports.school_code and s.user_id = (select auth.uid()) and s.duty in ('head','records')
));

create function public.send_school_library(p_id uuid,p_entries jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare school text; clean jsonb; saved public.inventory_reports%rowtype;
begin
  select m.school_code into school from public.inventory_members m where m.user_id = auth.uid() for share;
  if school is null or not public.has_role(auth.uid(),'school') then
    raise exception 'School account required' using errcode = '42501';
  end if;
  if p_id is null or jsonb_typeof(p_entries) is distinct from 'array'
    or jsonb_array_length(p_entries) > 7500 or octet_length(p_entries::text) > 4000000 then
    raise exception 'Invalid library register or size' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_entries) as i(serial integer,title text,"binding" text)
    where serial is null or serial not between 1 and 1000000000 or length(btrim(coalesce(title,''))) not between 1 and 250
      or coalesce("binding",'') not in ('','bound','unbound')
  ) or exists (
    select 1 from jsonb_to_recordset(p_entries) as i(serial integer) group by serial having count(*) > 1
  ) then raise exception 'Invalid library entry' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'serial',serial, 'title',btrim(title), 'author',left(coalesce(author,''),250), 'part',left(coalesce(part,''),250),
    'edition',left(coalesce(edition,''),250), 'binding',coalesce("binding",''), 'publisher',left(coalesce(publisher,''),250),
    'publication',left(coalesce(publication,''),250), 'sender',left(coalesce(sender,''),250),
    'incomingNumber',left(coalesce("incomingNumber",''),250), 'incomingDate',left(coalesce("incomingDate",''),10),
    'outgoingMethod',left(coalesce("outgoingMethod",''),250), 'outgoingNumber',left(coalesce("outgoingNumber",''),250),
    'outgoingDate',left(coalesce("outgoingDate",''),10), 'notes',left(coalesce(notes,''),600),
    'classification',left(coalesce(classification,''),250)
  ) order by serial),'[]') into clean
  from jsonb_to_recordset(p_entries) as i(serial integer,title text,author text,part text,edition text,"binding" text,
    publisher text,publication text,sender text,"incomingNumber" text,"incomingDate" text,"outgoingMethod" text,
    "outgoingNumber" text,"outgoingDate" text,notes text,classification text);

  insert into public.inventory_reports(id,school_code,sender_id,kind,items)
    values(p_id,school,auth.uid(),'library_register',clean) on conflict(id) do nothing;
  select * into saved from public.inventory_reports where id = p_id;
  if saved.sender_id is distinct from auth.uid() or saved.school_code is distinct from school
    or saved.kind is distinct from 'library_register' or saved.items is distinct from clean then
    raise exception 'Report ID conflict' using errcode = '23505';
  end if;
end;
$$;

create function public.get_school_library(p_school text)
returns table (items jsonb,created_at timestamptz) language sql stable security invoker set search_path = '' as $$
  select r.items,r.created_at from public.inventory_reports r
  where r.school_code = p_school and r.kind = 'library_register'
  order by r.created_at desc,r.id desc limit 1;
$$;
revoke all on function public.send_school_library(uuid,jsonb),public.get_school_library(text) from public,anon,authenticated;
grant execute on function public.send_school_library(uuid,jsonb),public.get_school_library(text) to authenticated;
