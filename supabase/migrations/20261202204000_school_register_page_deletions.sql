create table public.school_register_page_deletions (
  id uuid primary key,
  school_code text not null references public.inventory_schools(code),
  sender_id uuid not null,
  category text not null,
  page integer not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.school_register_page_deletions enable row level security;
revoke all on public.school_register_page_deletions from anon,authenticated;
grant select on public.school_register_page_deletions to authenticated;
create index school_register_page_deletions_lookup on public.school_register_page_deletions
  (school_code,category,page,created_at desc,id desc);
create policy school_register_page_deletions_staff on public.school_register_page_deletions
  for select to authenticated using (exists(
    select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=school_code and s.user_id=(select auth.uid()) and s.duty in ('head','records')
  ));

create function public.remove_school_source_register_page(p_id uuid,p_category text,p_page integer)
returns void language plpgsql security definer set search_path='' as $$
declare school text;
begin
  select school_code into school from public.inventory_members where user_id=auth.uid() for share;
  if school is null or not public.has_role(auth.uid(),'school') then
    raise exception 'School required' using errcode='42501';
  end if;
  if p_id is null or p_category is null or p_category not in
    ('sports','vocational','furniture','computers','physics_lab','biology_lab','chemistry_lab','textbooks','other','library')
    or p_page is null or p_page not between 1 and 1000000000 then
    raise exception 'Invalid register page' using errcode='22023';
  end if;
  insert into public.school_register_page_deletions(id,school_code,sender_id,category,page)
    values(p_id,school,auth.uid(),p_category,p_page) on conflict(id) do nothing;
  if not exists (select 1 from public.school_register_page_deletions
    where id=p_id and school_code=school and sender_id=auth.uid() and category=p_category and page=p_page) then
    raise exception 'Deletion ID conflict' using errcode='23505';
  end if;
end; $$;
revoke all on function public.remove_school_source_register_page(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.remove_school_source_register_page(uuid,text,integer) to authenticated;

create or replace function public.submit_school_register_pages(p_id uuid,p_snapshot boolean,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare school text; clean jsonb; saved public.school_register_submissions%rowtype;
begin
  select school_code into school from public.inventory_members where user_id=auth.uid() for share;
  if school is null or not public.has_role(auth.uid(),'school') then
    raise exception 'School required' using errcode='42501';
  end if;
  if p_id is null or p_snapshot is null or jsonb_typeof(p_entries) is distinct from 'array'
    or jsonb_array_length(p_entries) >5000 or (not p_snapshot and jsonb_array_length(p_entries)<>1)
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
  select coalesce(jsonb_agg(jsonb_build_object('category',category,'page',page,'name',btrim(name),'unit',btrim(coalesce(unit,'')),
    'balance',balance,'existing',existing) order by category,page),'[]'::jsonb) into clean
  from jsonb_to_recordset(p_entries) as x(category text,page integer,name text,unit text,balance numeric,existing numeric);
  insert into public.school_register_submissions(id,school_code,sender_id,snapshot,entries)
    values(p_id,school,auth.uid(),p_snapshot,clean) on conflict(id) do nothing;
  select * into saved from public.school_register_submissions where id=p_id;
  if saved.sender_id is distinct from auth.uid() or saved.school_code is distinct from school or
    saved.snapshot is distinct from p_snapshot or saved.entries is distinct from clean then
    raise exception 'Submission ID conflict' using errcode='23505';
  end if;
end; $$;

create or replace function public.get_school_source_register_pages(
  p_school text, p_category text default null, p_search text default null, p_offset integer default 0
)
returns jsonb language sql stable security invoker set search_path='' as $$
  with allowed as (
    select c.code from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=p_school and s.user_id=(select auth.uid()) and s.duty in ('head','records')
  ), snapshot as (
    select q.id,q.created_at,q.entries from public.school_register_submissions q join allowed a on q.school_code=a.code
    where q.snapshot order by q.created_at desc,q.id desc limit 1
  ), inventory as (
    select r.id,r.created_at,r.items from public.inventory_reports r join allowed a on r.school_code=a.code
    where r.kind='inventory' and not exists (select 1 from snapshot)
    order by r.created_at desc,r.id desc limit 1
  ), library as (
    select r.id,r.created_at,r.items from public.inventory_reports r join allowed a on r.school_code=a.code
    where r.kind='library_register' order by r.created_at desc,r.id desc limit 1
  ), source_rows as (
    select s.created_at,s.id,e->>'category' category,(e->>'page')::integer page,e->>'name' name,e->>'unit' unit,
      (e->>'balance')::numeric balance,(e->>'existing')::numeric existing
    from snapshot s cross join lateral jsonb_array_elements(s.entries) e
    where e->>'category'<>'library' or not exists(select 1 from library l where (l.created_at,l.id)>(s.created_at,s.id))
    union all
    select q.created_at,q.id,e->>'category',(e->>'page')::integer,e->>'name',e->>'unit',
      (e->>'balance')::numeric,(e->>'existing')::numeric
    from public.school_register_submissions q join allowed a on q.school_code=a.code
    cross join lateral jsonb_array_elements(q.entries) e
    where not q.snapshot
      and not exists(select 1 from snapshot s where (s.created_at,s.id)>=(q.created_at,q.id))
      and (e->>'category'<>'library' or not exists(select 1 from library l where (l.created_at,l.id)>=(q.created_at,q.id)))
    union all
    select i.created_at,i.id,e->>'category',row_number() over (partition by e->>'category' order by pos)::integer,
      e->>'name','',(e->>'balance')::numeric,(e->>'existing')::numeric
    from inventory i cross join lateral jsonb_array_elements(i.items) with ordinality as items(e,pos)
    union all
    select l.created_at,l.id,'library',(e->>'serial')::integer,e->>'title','نسخة',1,
      case when nullif(e->>'outgoingNumber','') is not null or nullif(e->>'outgoingDate','') is not null then 0 else 1 end
    from library l cross join lateral jsonb_array_elements(l.items) e
    where not exists(select 1 from snapshot s where (s.created_at,s.id)>=(l.created_at,l.id))
  ), latest as (
    select distinct on (category,page) * from source_rows where page is not null
    order by category,page,created_at desc,id desc
  ), visible as (
    select l.* from latest l where not exists (
      select 1 from public.school_register_page_deletions d join allowed a on a.code=d.school_code
      where d.category=l.category and d.page=l.page and (d.created_at,d.id)>=(l.created_at,l.id)
    )
  ), filtered as (
    select category,page,name,unit,balance,existing from visible
    where (p_category is null or category=p_category)
      and (nullif(btrim(p_search),'') is null or strpos(lower(name),lower(btrim(p_search)))>0
        or page::text=btrim(p_search))
    order by category,page
  )
  select jsonb_build_object('rows',coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by category,page)
      from (select * from filtered limit 100 offset greatest(coalesce(p_offset,0),0)) page_rows
    ),'[]'::jsonb),
    'has_source',exists(select 1 from snapshot) or exists(select 1 from inventory)
      or exists(select 1 from library) or exists(select 1 from source_rows)
      or exists(select 1 from public.school_register_page_deletions d join allowed a on a.code=d.school_code),
    'total',(select count(*) from filtered),
    'categories',coalesce((select jsonb_object_agg(category,row_count)
      from (select category,count(*) row_count from visible group by category) counts),'{}'::jsonb));
$$;
revoke all on function public.get_school_source_register_pages(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.get_school_source_register_pages(text,text,text,integer) to authenticated;

create function public.compare_school_register_pages(p_school text,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  with first_page as (
    select public.get_school_source_register_pages(p_school) result
    where exists (
      select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
      where c.code=p_school and s.user_id=(select auth.uid()) and s.duty in ('head','records')
    )
  ), school_rows as (
    select entry->>'category' category,(entry->>'page')::integer page,entry material
    from first_page f
    cross join lateral generate_series(0,greatest(0,(f.result->>'total')::integer-1),100) n
    cross join lateral jsonb_array_elements(
      case when n=0 then f.result->'rows'
      else public.get_school_source_register_pages(p_school,null,null,n)->'rows' end
    ) entry
    where (f.result->>'has_source')::boolean
  ), approved as (
    select r.category,r.page,r.material from public.directorate_school_register r
    where r.school_code=p_school and exists(select 1 from first_page where (result->>'has_source')::boolean)
  ), differences as (
    select coalesce(s.category,a.category) category,coalesce(s.page,a.page) page,
      s.material school,a.material directorate
    from school_rows s full join approved a using(category,page)
    where s.material is distinct from a.material
  )
  select jsonb_build_object(
    'has_source',(f.result->>'has_source')::boolean,
    'total',(select count(*) from differences),
    'rows',coalesce((select jsonb_agg(to_jsonb(d) order by category,page)
      from (select * from differences order by category,page limit 100 offset greatest(coalesce(p_offset,0),0)) d),'[]'::jsonb)
  ) from first_page f;
$$;
revoke all on function public.compare_school_register_pages(text,integer) from public,anon,authenticated;
grant execute on function public.compare_school_register_pages(text,integer) to authenticated;
