create table public.directorate_material_year_summaries (
  directorate_code text not null,
  archive_year integer not null,
  updated_at timestamptz not null default now(),
  summary jsonb not null,
  primary key(directorate_code,archive_year)
);
alter table public.directorate_material_year_summaries enable row level security;
revoke all on public.directorate_material_year_summaries from public,anon,authenticated;
grant select on public.directorate_material_year_summaries to authenticated;
create policy directorate_material_year_summary_read on public.directorate_material_year_summaries for select to authenticated using (
  exists(select 1 from public.directorate_staff s where s.user_id=(select auth.uid()) and s.duty='head'
    and s.directorate_code=directorate_material_year_summaries.directorate_code)
);

create function public.material_archive_cleanup_candidates(p_year integer,p_directorate text)
returns table(id uuid) language sql stable set search_path='' as $$
  with available as (
    select r.*,row_number() over(partition by r.school_code,r.kind order by r.created_at desc,r.id desc) as age
    from public.inventory_reports r join public.inventory_schools s on s.code=r.school_code
    where s.directorate_code=p_directorate and r.kind in ('inventory','school_register','library_register') and r.removed_at is null
  )
  select a.id from available a
  where a.age>1 and extract(year from a.created_at at time zone 'Asia/Amman')=p_year
    and not exists(select 1 from public.inventory_reports child where child.parent_id=a.id)
  order by a.id;
$$;
revoke all on function public.material_archive_cleanup_candidates(integer,text) from public,anon,authenticated;

create function public.prepare_material_archive_cleanup(p_year integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare office text; from_date date; end_date date; closing jsonb; reports jsonb;
begin
  select directorate_code into office from public.directorate_staff where user_id=auth.uid() and duty='head';
  if office is null then raise exception 'Head of supplies required' using errcode='42501'; end if;
  if p_year is null or p_year<2000 or p_year>=extract(year from current_timestamp at time zone 'Asia/Amman') then
    raise exception 'Select a completed year' using errcode='22023';
  end if;
  from_date := make_date(p_year,1,1);
  end_date := make_date(p_year+1,1,1);

  with latest as (
    select distinct on (r.school_code) r.school_code,r.items
    from public.inventory_reports r join public.inventory_schools s on s.code=r.school_code
    where s.directorate_code=office and r.kind='inventory' and r.removed_at is null
      and r.created_at >= (from_date::timestamp at time zone 'Asia/Amman')
      and r.created_at < (end_date::timestamp at time zone 'Asia/Amman')
    order by r.school_code,r.created_at desc,r.id desc
  ), category_totals as (
    select r.school_code,x.category,count(*) as items,sum(x.balance) as balance,sum(x.existing) as existing
    from latest r cross join lateral jsonb_to_recordset(r.items) as x(category text,balance numeric,existing numeric)
    group by r.school_code,x.category
  ), stock as (
    select m.desk,m.register,m.page_no,m.name,m.unit,coalesce(sum(case when v.direction='receive' then v.quantity else -v.quantity end),0) balance
    from public.directorate_materials m left join public.directorate_movements v on v.material_id=m.id and v.posted_on<end_date
    where m.directorate_code=office and exists (
      select 1 from public.directorate_movements p where p.material_id=m.id and p.posted_on<end_date
    )
    group by m.id
  )
  select jsonb_build_object('year',p_year,
    'school_categories',coalesce((select jsonb_agg(to_jsonb(t) order by t.school_code,t.category) from category_totals t),'[]'::jsonb),
    'directorate_balances',coalesce((select jsonb_agg(to_jsonb(s) order by s.desk,s.register,s.page_no) from stock s),'[]'::jsonb)
  ) into closing;

  select coalesce(jsonb_agg(id order by id),'[]'::jsonb) into reports
    from public.material_archive_cleanup_candidates(p_year,office);
  return jsonb_build_object('summary',closing,'report_ids',reports);
end; $$;

create function public.close_material_archive_year(p_year integer,p_report_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare office text; archived jsonb; removed integer;
begin
  select directorate_code into office from public.directorate_staff where user_id=auth.uid() and duty='head' for share;
  if office is null then raise exception 'Head of supplies required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('material-year:'||office,0));
  if exists(select 1 from public.directorate_material_year_summaries where directorate_code=office and archive_year=p_year)
    then return 0; end if;
  archived := public.prepare_material_archive_cleanup(p_year);
  if to_jsonb(p_report_ids) is distinct from archived->'report_ids' then
    raise exception 'Archive list has changed' using errcode='40001';
  end if;
  -- Retain the closing figures before removing any archived reports.
  insert into public.directorate_material_year_summaries(directorate_code,archive_year,summary)
    values(office,p_year,archived->'summary');
  delete from public.inventory_reports r using public.material_archive_cleanup_candidates(p_year,office) c
    where r.id=c.id and r.id=any(p_report_ids);
  get diagnostics removed=row_count;
  if removed<>cardinality(p_report_ids) then
    raise exception 'Archive list has changed' using errcode='40001';
  end if;
  return removed;
end; $$;
revoke all on function public.prepare_material_archive_cleanup(integer),public.close_material_archive_year(integer,uuid[]) from public,anon,authenticated;
grant execute on function public.prepare_material_archive_cleanup(integer),public.close_material_archive_year(integer,uuid[]) to authenticated;
