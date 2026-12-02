create table public.school_register_submissions (
  id uuid primary key,
  school_code text not null references public.inventory_schools(code),
  sender_id uuid not null,
  snapshot boolean not null,
  entries jsonb not null,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid
);
create index school_register_pending on public.school_register_submissions(school_code,created_at,id) where approved_at is null;
create table public.directorate_school_register (
  school_code text not null references public.inventory_schools(code),
  category text not null,
  page integer not null,
  material jsonb not null,
  source_id uuid not null references public.school_register_submissions(id),
  source_created_at timestamptz not null,
  primary key(school_code,category,page)
);
create table public.directorate_employee_receipts (
  id uuid primary key,
  directorate_code text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  details jsonb not null,
  entries jsonb not null
);
alter table public.school_register_submissions enable row level security;
alter table public.directorate_school_register enable row level security;
alter table public.directorate_employee_receipts enable row level security;
revoke all on public.school_register_submissions,public.directorate_school_register,public.directorate_employee_receipts from public,anon,authenticated;
grant select on public.school_register_submissions,public.directorate_school_register,public.directorate_employee_receipts to authenticated;
create policy school_register_submission_read on public.school_register_submissions for select to authenticated using (
  sender_id = (select auth.uid()) or exists (
    select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=school_register_submissions.school_code and s.user_id=(select auth.uid()) and s.duty in ('head','records')
  )
);
create policy directorate_register_read on public.directorate_school_register for select to authenticated using (exists (
  select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
  where c.code=directorate_school_register.school_code and s.user_id=(select auth.uid()) and s.duty in ('head','records')
));
create policy directorate_receipt_read on public.directorate_employee_receipts for select to authenticated using (exists (
  select 1 from public.directorate_staff s where s.directorate_code=directorate_employee_receipts.directorate_code
    and s.user_id=(select auth.uid()) and s.duty in ('head','custody')
));

create function public.submit_school_register_pages(p_id uuid,p_snapshot boolean,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare school text; clean jsonb; saved public.school_register_submissions%rowtype;
begin
  select school_code into school from public.inventory_members where user_id=auth.uid() for share;
  if school is null or not public.has_role(auth.uid(),'school') then
    raise exception 'School required' using errcode='42501';
  end if;
  if p_id is null or p_snapshot is null or jsonb_typeof(p_entries) is distinct from 'array'
    or jsonb_array_length(p_entries) not between 1 and 5000 or (not p_snapshot and jsonb_array_length(p_entries)<>1)
    or octet_length(p_entries::text)>4000000 then
    raise exception 'Invalid register submission' using errcode='22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_entries) as x(category text,page integer,name text,unit text,balance numeric,existing numeric)
    where category is null or category not in ('sports','vocational','furniture','computers','physics_lab','biology_lab','chemistry_lab','textbooks','other','library')
      or page is null or page not between 1 and 1000000000 or length(btrim(coalesce(name,''))) not between 1 and 250
      or length(coalesce(unit,''))>60 or balance is null or existing is null or balance not between 0 and 1000000000
      or existing not between 0 and 1000000000
  ) or exists (
    select 1 from jsonb_to_recordset(p_entries) as x(category text,page integer) group by category,page having count(*)>1
  ) then raise exception 'Invalid material or duplicate page' using errcode='22023'; end if;
  select jsonb_agg(jsonb_build_object('category',category,'page',page,'name',btrim(name),'unit',btrim(coalesce(unit,'')),
    'balance',balance,'existing',existing) order by category,page) into clean
  from jsonb_to_recordset(p_entries) as x(category text,page integer,name text,unit text,balance numeric,existing numeric);
  insert into public.school_register_submissions(id,school_code,sender_id,snapshot,entries)
    values(p_id,school,auth.uid(),p_snapshot,clean) on conflict(id) do nothing;
  select * into saved from public.school_register_submissions where id=p_id;
  if saved.sender_id is distinct from auth.uid() or saved.school_code is distinct from school or
    saved.snapshot is distinct from p_snapshot or saved.entries is distinct from clean then
    raise exception 'Submission ID conflict' using errcode='23505';
  end if;
end; $$;

create function public.approve_school_register_pages(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare incoming public.school_register_submissions%rowtype;
begin
  select q.* into incoming from public.school_register_submissions q
  join public.inventory_schools c on c.code=q.school_code
  join public.directorate_staff s on s.directorate_code=c.directorate_code
  where q.id=p_id and s.user_id=auth.uid() and s.duty in ('head','records') for update of q;
  if not found then raise exception 'Approval access denied' using errcode='42501'; end if;
  if incoming.approved_at is not null then return; end if;
  insert into public.directorate_school_register as r(school_code,category,page,material,source_id,source_created_at)
  select incoming.school_code,item->>'category',(item->>'page')::integer,item,incoming.id,incoming.created_at
  from jsonb_array_elements(incoming.entries) as item
  order by item->>'category',(item->>'page')::integer
  on conflict(school_code,category,page) do update
    set material=excluded.material,source_id=excluded.source_id,source_created_at=excluded.source_created_at
    where (excluded.source_created_at,excluded.source_id)>(r.source_created_at,r.source_id);
  update public.school_register_submissions set approved_at=clock_timestamp(),approved_by=auth.uid() where id=incoming.id;
end; $$;

create function public.save_directorate_employee_receipt(p_id uuid,p_details jsonb,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare staff public.directorate_staff%rowtype; saved public.directorate_employee_receipts%rowtype;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() for share;
  if not found or staff.duty not in ('head','custody') then raise exception 'Custody access denied' using errcode='42501'; end if;
  if p_id is null or jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_entries) is distinct from 'array'
    or length(btrim(coalesce(p_details->>'employee',''))) not between 1 and 150 or jsonb_array_length(p_entries) not between 1 and 100
    or octet_length(p_details::text)>4000 or octet_length(p_entries::text)>100000 then
    raise exception 'Invalid employee receipt' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_entries) as x(material text,quantity numeric)
    where length(btrim(coalesce(material,''))) not between 1 and 250 or quantity is null or quantity not between 0.001 and 1000000000)
    then raise exception 'Invalid receipt material' using errcode='22023';
  end if;
  insert into public.directorate_employee_receipts(id,directorate_code,created_by,details,entries)
    values(p_id,staff.directorate_code,auth.uid(),p_details,p_entries) on conflict(id) do nothing;
  select * into saved from public.directorate_employee_receipts where id=p_id;
  if saved.created_by is distinct from auth.uid() or saved.details is distinct from p_details or saved.entries is distinct from p_entries
    then raise exception 'Receipt ID conflict' using errcode='23505'; end if;
end; $$;

revoke all on function public.submit_school_register_pages(uuid,boolean,jsonb),public.approve_school_register_pages(uuid),
  public.save_directorate_employee_receipt(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.submit_school_register_pages(uuid,boolean,jsonb),public.approve_school_register_pages(uuid),
  public.save_directorate_employee_receipt(uuid,jsonb,jsonb) to authenticated;

create function public.list_pending_school_registers()
returns table(school_code text,pending bigint)
language sql stable security invoker set search_path='' as $$
  select q.school_code,count(*) from public.school_register_submissions q
  where q.approved_at is null and exists (
    select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=q.school_code and s.user_id=(select auth.uid()) and s.duty in ('head','records')
  ) group by q.school_code;
$$;
revoke all on function public.list_pending_school_registers() from public,anon,authenticated;
grant execute on function public.list_pending_school_registers() to authenticated;
