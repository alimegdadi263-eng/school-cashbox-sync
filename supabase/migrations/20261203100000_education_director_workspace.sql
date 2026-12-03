begin;

alter table public.directorate_staff add column is_education_director boolean not null default false
  check (not is_education_director or duty='head');
alter table public.directorate_staff drop constraint directorate_staff_directorate_code_duty_key;
create unique index directorate_department_duty on public.directorate_staff(directorate_code,duty) where not is_education_director;
create unique index directorate_education_director on public.directorate_staff(directorate_code) where is_education_director;

create or replace function public.manage_directorate_staff(p_code text, p_duty text, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9][A-Z0-9-]{0,39}$'
    or p_duty is null or p_duty not in ('head','custody','supplies','records') then
    raise exception 'Invalid directorate role' using errcode = '22023';
  end if;
  if p_user is not null then perform 1 from auth.users where id = p_user for update; end if;
  if p_user is not null and (exists (select 1 from public.user_roles where user_id = p_user)
    or exists (select 1 from public.inventory_members where user_id = p_user)) then
    raise exception 'Dedicated staff account required' using errcode = '22023';
  end if;
  delete from public.directorate_staff where directorate_code = p_code and duty = p_duty and not is_education_director;
  if p_user is not null then
    insert into public.directorate_staff (user_id,directorate_code,duty) values (p_user,p_code,p_duty);
    update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{"inventory_directorate":true}'::jsonb
      where id = p_user;
  end if;
end;
$$;

create or replace function public.list_directorate_staff(p_code text)
returns table (user_id uuid, duty text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  return query select s.user_id,case when s.is_education_director then 'director' else s.duty end from public.directorate_staff s where s.directorate_code = p_code;
end;
$$;

create function public.assign_education_director(p_code text,p_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Admin required' using errcode='42501'; end if;
  if not exists(select 1 from public.inventory_schools where directorate_code=p_code) then
    raise exception 'Invalid directorate' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('education director'),hashtext(p_code));
  if p_user is not null then
    perform 1 from auth.users where id=p_user for update;
    if not found or exists(select 1 from public.user_roles where user_id=p_user)
      or exists(select 1 from public.inventory_members where user_id=p_user and directorate_code is distinct from p_code)
      or exists(select 1 from public.directorate_staff where user_id=p_user and (not is_education_director or directorate_code<>p_code))
    then raise exception 'Dedicated account required' using errcode='22023'; end if;
    delete from public.inventory_members where user_id=p_user and directorate_code=p_code;
  end if;
  delete from public.directorate_staff where directorate_code=p_code and is_education_director and user_id is distinct from p_user;
  if p_user is not null then
    insert into public.directorate_staff(user_id,directorate_code,duty,is_education_director)
      values(p_user,p_code,'head',true) on conflict(user_id) do nothing;
    update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb) || '{"inventory_directorate":true}'::jsonb
      where id=p_user;
  end if;
end; $$;

create function public.education_director_code()
returns text language sql stable security invoker set search_path='' as $$
  select directorate_code from public.directorate_staff where user_id=(select auth.uid()) and is_education_director;
$$;

create function public.education_school_overview()
returns table(code text,name text,last_sync timestamptz,statistics integer,pending integer)
language sql stable security invoker set search_path='' as $$
  select s.code,s.name,greatest(q.latest,r.latest,d.latest),coalesce(r.statistics,0),coalesce(q.pending,0)
  from public.inventory_schools s
  left join lateral (
    select max(created_at) latest,count(*) filter(where approved_at is null and rejected_at is null)::integer pending
    from public.school_register_submissions where school_code=s.code
  ) q on true
  left join lateral (
    select max(created_at) latest,count(*) filter(where kind='inventory')::integer statistics
    from public.inventory_reports where school_code=s.code and kind in ('inventory','school_register','library_register')
  ) r on true
  left join lateral (
    select max(created_at) latest from public.school_register_page_deletions where school_code=s.code
  ) d on true
  where s.directorate_code=public.education_director_code()
  order by s.name,s.code;
$$;

create table public.education_circulars (
  id uuid primary key,
  directorate_code text not null,
  author uuid not null default auth.uid(),
  title text not null check(length(btrim(title)) between 1 and 160),
  body text not null check(length(btrim(body)) between 1 and 3800),
  created_at timestamptz not null default clock_timestamp()
);
create table public.education_circular_deliveries (
  circular_id uuid not null references public.education_circulars(id) on delete cascade,
  school_code text not null references public.inventory_schools(code),
  report_id uuid not null unique references public.inventory_reports(id) on delete cascade,
  read_at timestamptz,
  primary key(circular_id,school_code)
);
alter table public.education_circulars enable row level security;
alter table public.education_circular_deliveries enable row level security;
revoke all on public.education_circulars, public.education_circular_deliveries from public,anon,authenticated;
grant select on public.education_circulars, public.education_circular_deliveries to authenticated;
create policy education_circular_director on public.education_circulars for select to authenticated
  using(directorate_code=public.education_director_code());
create policy education_circular_delivery_visible on public.education_circular_deliveries for select to authenticated using (
  exists(select 1 from public.education_circulars c where c.id=circular_id)
  or exists(select 1 from public.inventory_members m where m.user_id=(select auth.uid()) and m.school_code=education_circular_deliveries.school_code)
);

create function public.send_education_circular(p_id uuid,p_title text,p_body text,p_schools text[] default null)
returns void language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code(); target text; report uuid; existing public.education_circulars%rowtype;
begin
  if d is null then raise exception 'Director required' using errcode='42501'; end if;
  if p_schools is not null and (cardinality(p_schools)=0 or cardinality(p_schools)>1000
    or exists(select 1 from unnest(p_schools) x(code) where not exists(
      select 1 from public.inventory_schools s where s.code=x.code and s.directorate_code=d
    ))) then raise exception 'Invalid schools' using errcode='22023'; end if;
  insert into public.education_circulars(id,directorate_code,title,body) values(p_id,d,btrim(p_title),btrim(p_body))
    on conflict(id) do nothing;
  if not found then
    select * into existing from public.education_circulars where id=p_id;
    if existing.directorate_code is distinct from d or existing.author is distinct from auth.uid()
      or existing.title is distinct from btrim(p_title) or existing.body is distinct from btrim(p_body)
    then raise exception 'Circular ID conflict' using errcode='23505'; end if;
    return;
  end if;
  for target in select code from public.inventory_schools where directorate_code=d and (p_schools is null or code=any(p_schools)) loop
    report:=gen_random_uuid();
    perform public.send_inventory_report(report,target,'directorate_message',btrim(p_title)||E'\n\n'||btrim(p_body),'[]'::jsonb);
    insert into public.education_circular_deliveries(circular_id,school_code,report_id) values(p_id,target,report);
  end loop;
end; $$;

create function public.read_education_circular(p_report uuid)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare result timestamptz;
begin
  update public.education_circular_deliveries e set read_at=coalesce(read_at,clock_timestamp()) where e.report_id=p_report
    and exists(select 1 from public.inventory_members m where m.user_id=auth.uid() and m.school_code=e.school_code)
  returning read_at into result;
  if not found then raise exception 'Circular not available' using errcode='42501'; end if;
  return result;
end; $$;

create table public.school_material_needs (
  school_code text not null references public.inventory_schools(code),
  material text not null check(length(btrim(material)) between 1 and 250),
  unit text not null check(length(btrim(unit)) between 1 and 60),
  needed numeric(18,3) not null check(needed between 0 and 1000000000),
  surplus numeric(18,3) not null check(surplus between 0 and 1000000000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(school_code,material,unit)
);
alter table public.school_material_needs enable row level security;
revoke all on public.school_material_needs from public,anon,authenticated;
grant select on public.school_material_needs to authenticated;
create policy school_material_needs_visible on public.school_material_needs for select to authenticated using(
  exists(select 1 from public.inventory_members m where m.user_id=(select auth.uid()) and m.school_code=school_material_needs.school_code)
  or exists(select 1 from public.inventory_schools s where s.code=school_material_needs.school_code and s.directorate_code=public.education_director_code())
);

create function public.save_school_material_need(p_material text,p_unit text,p_needed numeric,p_surplus numeric)
returns void language plpgsql security definer set search_path='' as $$
declare school text;
begin
  select school_code into school from public.inventory_members where user_id=auth.uid() for share;
  if school is null or not public.has_role(auth.uid(),'school') then raise exception 'School required' using errcode='42501'; end if;
  if p_needed=0 and p_surplus=0 then
    delete from public.school_material_needs where school_code=school and material=btrim(p_material) and unit=btrim(p_unit);
  else
    insert into public.school_material_needs(school_code,material,unit,needed,surplus)
      values(school,btrim(p_material),btrim(p_unit),p_needed,p_surplus)
    on conflict(school_code,material,unit) do update
      set needed=excluded.needed,surplus=excluded.surplus,updated_at=clock_timestamp();
  end if;
end; $$;

create function public.education_material_statistics(p_search text)
returns table(school text,name text,material text,unit text,existing numeric,needed numeric,surplus numeric)
language sql stable security invoker set search_path='' as $$
  with schools as (
    select code,name from public.inventory_schools s where s.directorate_code=public.education_director_code()
      and length(btrim(p_search)) between 2 and 250
  ), first_pages as materialized (
    select s.code,public.get_school_source_register_pages(s.code,null,btrim(p_search),0) data from schools s
  ), pages as (
    select f.code,e->>'name' material,e->>'unit' unit,(e->>'existing')::numeric quantity
    from first_pages f cross join lateral generate_series(0,(f.data->>'total')::int-1,100) n
    cross join lateral jsonb_array_elements(case when n=0 then f.data->'rows'
      else public.get_school_source_register_pages(f.code,null,btrim(p_search),n)->'rows' end) e
  ), stock as (
    select code,material,unit,sum(quantity) existing from pages
    where strpos(lower(material),lower(btrim(p_search)))>0 group by code,material,unit
  ), needs as (
    select n.* from public.school_material_needs n join schools s on s.code=n.school_code
    where strpos(lower(n.material),lower(btrim(p_search)))>0
  )
  select s.code,s.name,coalesce(a.material,b.material),coalesce(a.unit,b.unit),a.existing,b.needed,b.surplus
  from stock a full join needs b on a.code=b.school_code and a.material=b.material and a.unit=b.unit
  join schools s on s.code=coalesce(a.code,b.school_code)
  order by s.name,coalesce(a.material,b.material),coalesce(a.unit,b.unit)
  limit 1000;
$$;

revoke all on function public.assign_education_director(text,uuid) from public,anon,authenticated;
grant execute on function public.assign_education_director(text,uuid) to authenticated;
revoke all on function public.education_director_code() from public,anon,authenticated;
grant execute on function public.education_director_code() to authenticated;
revoke all on function public.education_school_overview() from public,anon,authenticated;
grant execute on function public.education_school_overview() to authenticated;
revoke all on function public.send_education_circular(uuid,text,text,text[]) from public,anon,authenticated;
grant execute on function public.send_education_circular(uuid,text,text,text[]) to authenticated;
revoke all on function public.read_education_circular(uuid) from public,anon,authenticated;
grant execute on function public.read_education_circular(uuid) to authenticated;
revoke all on function public.save_school_material_need(text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.save_school_material_need(text,text,numeric,numeric) to authenticated;
revoke all on function public.education_material_statistics(text) from public,anon,authenticated;
grant execute on function public.education_material_statistics(text) to authenticated;

create table public.education_director_audit (
  id bigint generated always as identity primary key,
  directorate_code text not null,
  actor uuid not null default auth.uid(),
  action text not null,
  target text not null,
  reason text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.education_director_audit enable row level security;
revoke all on public.education_director_audit from public,anon,authenticated;
grant select on public.education_director_audit to authenticated;
create policy education_audit_director on public.education_director_audit for select to authenticated
  using(directorate_code=public.education_director_code());

alter function public.change_directorate_material_page(uuid,integer,text,text,boolean,integer,text,text) rename to change_directorate_material_page_base;
revoke all on function public.change_directorate_material_page_base(uuid,integer,text,text,boolean,integer,text,text) from public,anon,authenticated;
create function public.change_directorate_material_page(p_id uuid,p_expected_page integer,p_expected_name text,p_expected_unit text,p_delete boolean,p_page integer default null,p_name text default null,p_unit text default null,p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code();
begin
  if d is not null and length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception 'Reason required' using errcode='22023';
  end if;
  perform public.change_directorate_material_page_base(p_id,p_expected_page,p_expected_name,p_expected_unit,p_delete,p_page,p_name,p_unit);
  if d is not null then
    insert into public.education_director_audit(directorate_code,action,target,reason)
      values(d,case when p_delete then 'حذف صفحة مادة' else 'تعديل صفحة مادة' end,p_id::text,btrim(p_reason));
  end if;
end; $$;
revoke all on function public.change_directorate_material_page(uuid,integer,text,text,boolean,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.change_directorate_material_page(uuid,integer,text,text,boolean,integer,text,text,text) to authenticated;

alter function public.correct_directorate_movement(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text) rename to correct_directorate_movement_base;
revoke all on function public.correct_directorate_movement_base(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text) from public,anon,authenticated;
create function public.correct_directorate_movement(p_id uuid,p_expected timestamptz,p_delete boolean,p_date date default null,p_reference text default null,p_party text default null,p_quantity numeric default null,p_serial_from bigint default null,p_serial_to bigint default null,p_signed_by text default null,p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code();
begin
  if d is not null and length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception 'Reason required' using errcode='22023';
  end if;
  perform public.correct_directorate_movement_base(p_id,p_expected,p_delete,p_date,p_reference,p_party,p_quantity,p_serial_from,p_serial_to,p_signed_by);
  if d is not null then
    insert into public.education_director_audit(directorate_code,action,target,reason)
      values(d,case when p_delete then 'حذف حركة' else 'تعديل حركة' end,p_id::text,btrim(p_reason));
  end if;
end; $$;
revoke all on function public.correct_directorate_movement(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text,text) from public,anon,authenticated;
grant execute on function public.correct_directorate_movement(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text,text) to authenticated;

alter function public.remove_approved_school_register_page(text,text,integer,uuid) rename to remove_approved_school_register_page_base;
revoke all on function public.remove_approved_school_register_page_base(text,text,integer,uuid) from public,anon,authenticated;
create function public.remove_approved_school_register_page(p_school text,p_category text,p_page integer,p_source uuid,p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code();
begin
  if d is not null and length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception 'Reason required' using errcode='22023';
  end if;
  perform public.remove_approved_school_register_page_base(p_school,p_category,p_page,p_source);
  if d is not null then
    insert into public.education_director_audit(directorate_code,action,target,reason)
      values(d,'حذف صفحة معتمدة',p_school||' / '||p_category||' / '||p_page::text,btrim(p_reason));
  end if;
end; $$;
revoke all on function public.remove_approved_school_register_page(text,text,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.remove_approved_school_register_page(text,text,integer,uuid,text) to authenticated;

create function public.edit_education_approved_material(
  p_school text,p_category text,p_page integer,p_expected jsonb,p_name text,p_unit text,p_balance numeric,p_existing numeric,p_reason text
)
returns void language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code();
begin
  if d is null or not exists(select 1 from public.inventory_schools s where s.code=p_school and s.directorate_code=d) then
    raise exception 'Director required' using errcode='42501';
  end if;
  if length(btrim(coalesce(p_reason,''))) not between 1 and 500
    or length(btrim(coalesce(p_name,''))) not between 1 and 250
    or length(coalesce(p_unit,'')) > 60 or p_balance is null or p_existing is null
    or p_balance not between 0 and 1000000000 or p_existing not between 0 and 1000000000 then
    raise exception 'Invalid material correction' using errcode='22023';
  end if;
  update public.directorate_school_register r set material=r.material||jsonb_build_object(
    'name',btrim(p_name),'unit',btrim(coalesce(p_unit,'')),'balance',p_balance,'existing',p_existing)
  where r.school_code=p_school and r.category=p_category and r.page=p_page and r.material=p_expected;
  if not found then raise exception 'Material changed' using errcode='40001'; end if;
  insert into public.education_director_audit(directorate_code,action,target,reason) values
    (d,'تعديل مادة معتمدة',p_school||' / '||p_category||' / '||p_page::text,btrim(p_reason));
end; $$;
revoke all on function public.edit_education_approved_material(text,text,integer,jsonb,text,text,numeric,numeric,text) from public,anon,authenticated;
grant execute on function public.edit_education_approved_material(text,text,integer,jsonb,text,text,numeric,numeric,text) to authenticated;

create function public.log_education_register_decision()
returns trigger language plpgsql security definer set search_path='' as $$
declare d text := public.education_director_code();
begin
  if d is not null then
    if old.rejected_at is null and new.rejected_at is not null then
      insert into public.education_director_audit(directorate_code,action,target,reason)
        values(d,'إعادة إرسالية المدرسة',new.school_code||' / '||new.id::text,new.rejection_reason);
    elsif old.approved_at is null and new.approved_at is not null then
      insert into public.education_director_audit(directorate_code,action,target,reason)
        values(d,'اعتماد إرسالية المدرسة',new.school_code||' / '||new.id::text,'اعتماد السجلات الواردة');
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.log_education_register_decision() from public,anon,authenticated;
create trigger audit_education_register_decision after update of approved_at,rejected_at
  on public.school_register_submissions for each row execute function public.log_education_register_decision();

-- Preserve the existing department head and only upgrade the known legacy directorate account.
do $$
declare account uuid;
begin
  select u.id into account from auth.users u join public.inventory_members m on m.user_id=u.id
    where lower(u.email)='zeyad@school.com' and m.directorate_code='DIRECTORATE-01'
      and not exists(select 1 from public.user_roles r where r.user_id=u.id)
      and not exists(select 1 from public.directorate_staff s where s.user_id=u.id);
  if account is not null and not exists(select 1 from public.directorate_staff
    where directorate_code='DIRECTORATE-01' and is_education_director)
  then
    delete from public.inventory_members where user_id=account and directorate_code='DIRECTORATE-01';
    insert into public.directorate_staff(user_id,directorate_code,duty,is_education_director)
      values(account,'DIRECTORATE-01','head',true);
    update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb) || '{"inventory_directorate":true}'::jsonb
      where id=account;
  end if;
end; $$;

commit;

select s.directorate_code,u.email
from public.directorate_staff s join auth.users u on u.id=s.user_id
where s.is_education_director and s.directorate_code='DIRECTORATE-01';
