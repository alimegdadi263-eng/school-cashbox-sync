create function public.get_school_source_register_pages(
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
  ), filtered as (
    select category,page,name,unit,balance,existing from latest
    where (p_category is null or category=p_category)
      and (nullif(btrim(p_search),'') is null or strpos(lower(name),lower(btrim(p_search)))>0
        or page::text=btrim(p_search))
    order by category,page
  )
  select jsonb_build_object('rows',coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by category,page)
      from (select * from filtered limit 100 offset greatest(coalesce(p_offset,0),0)) page_rows
    ),'[]'::jsonb),
    'total',(select count(*) from filtered),
    'categories',coalesce((select jsonb_object_agg(category,row_count)
      from (select category,count(*) row_count from latest group by category) counts),'{}'::jsonb));
$$;
revoke all on function public.get_school_source_register_pages(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.get_school_source_register_pages(text,text,text,integer) to authenticated;
