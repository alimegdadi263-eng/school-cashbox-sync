alter table public.inventory_reports
  add column if not exists removed_at timestamptz,
  add column if not exists removed_by uuid references auth.users(id) on delete set null;

drop policy if exists hide_removed_school_reports on public.inventory_reports;
create policy hide_removed_school_reports on public.inventory_reports
as restrictive for select to authenticated using (removed_at is null);

create or replace function public.remove_school_report(p_report uuid,p_school text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  is_head boolean;
  is_school boolean;
begin
  select exists (
    select 1 from public.directorate_staff s join public.inventory_schools sc on sc.directorate_code = s.directorate_code
    where s.user_id = caller and s.duty = 'head' and sc.code = p_school
  ) into is_head;
  select public.has_role(caller,'school') and exists (
    select 1 from public.inventory_members m where m.user_id = caller and m.school_code = p_school
  ) into is_school;
  if not (is_head or coalesce(is_school,false)) then
    raise exception 'Report removal access denied' using errcode = '42501';
  end if;
  update public.inventory_reports
    set removed_at = coalesce(removed_at,clock_timestamp()), removed_by = case when removed_at is null then caller else removed_by end
    where id = p_report and school_code = p_school and kind in ('inventory','school_register','library_register')
      and (is_head or sender_id = caller);
  if not found then raise exception 'Report unavailable' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.remove_school_report(uuid,text) from public,anon,authenticated;
grant execute on function public.remove_school_report(uuid,text) to authenticated;

drop function public.get_school_library(text);
create function public.get_school_library(p_school text)
returns table (items jsonb,created_at timestamptz,id uuid) language sql stable security invoker set search_path = '' as $$
  select r.items,r.created_at,r.id from public.inventory_reports r
  where r.school_code = p_school and r.kind = 'library_register'
  order by r.created_at desc,r.id desc limit 1;
$$;
revoke all on function public.get_school_library(text) from public,anon,authenticated;
grant execute on function public.get_school_library(text) to authenticated;

create or replace function public.compare_school_supplies(p_school text)
returns table (name text, unit text, issued numeric, item_names_found bigint, reported numeric)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select sc.code,sc.directorate_code from public.inventory_schools sc
    join public.directorate_staff s on s.directorate_code = sc.directorate_code
    where sc.code = p_school and s.user_id = auth.uid() and s.duty in ('head','records')
  ), last_report as (
    select r.items,r.created_at from public.inventory_reports r join allowed a on a.code = r.school_code
    where r.kind = 'inventory' and r.removed_at is null order by r.created_at desc, r.id desc limit 1
  ), dispatched as (
    select m.name,m.unit,sum(case when v.direction = 'issue' then v.quantity else -v.quantity end) as issued from public.directorate_movements v
    join public.directorate_materials m on m.id = v.material_id
    join allowed a on a.code = v.school_code and a.directorate_code = m.directorate_code
    join last_report r on v.posted_on <= (r.created_at at time zone 'Asia/Amman')::date and v.recorded_at <= r.created_at
    where m.register <> 'licenses'
    group by m.name,m.unit
  )
  select d.name,d.unit,d.issued,count(i.name),sum(i.existing) from dispatched d
  cross join last_report r left join lateral jsonb_to_recordset(r.items) as i(name text, existing numeric)
    on lower(btrim(i.name)) = lower(btrim(d.name))
  group by d.name,d.unit,d.issued order by d.name,d.unit;
$$;
