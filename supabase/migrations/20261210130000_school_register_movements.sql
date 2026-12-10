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
    where category is null or (category not in ('sports','vocational','furniture','computers','physics_lab','biology_lab','chemistry_lab','textbooks','other','library') and category !~ '^custom:[^[:cntrl:]]{1,60}$')
      or page is null or page not between 1 and 1000000000 or length(btrim(coalesce(name,''))) not between 1 and 250
      or length(coalesce(unit,''))>60 or balance is null or existing is null or balance not between 0 and 1000000000
      or existing not between 0 and 1000000000
  ) or exists (
    select 1 from jsonb_to_recordset(p_entries) as x(category text,page integer) group by category,page having count(*)>1
  ) then raise exception 'Invalid material or duplicate page' using errcode='22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_entries) e
    where e ? 'movements' and jsonb_typeof(e->'movements') is distinct from 'array'
  ) then raise exception 'Invalid movement list' using errcode='22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_entries) e
    cross join lateral jsonb_to_recordset(e->'movements') as m(date text, reference text, party text, direction text, quantity numeric, balance numeric)
    where m.date is null or m.date !~ '^\d{4}-\d{2}-\d{2}$'
      or m.reference is null or length(m.reference)>150 or m.party is null or length(m.party)>250
      or m.direction is null or m.direction not in ('receive','issue')
      or m.quantity is null or m.quantity not between 0 and 1000000000
      or m.balance is null or m.balance not between 0 and 1000000000
  ) then raise exception 'Invalid register movement' using errcode='22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('category',category,'page',page,'name',btrim(name),'unit',btrim(coalesce(unit,'')),
    'balance',balance,'existing',existing) ||
    case when movements is null then '{}'::jsonb else jsonb_build_object('movements', (
      select coalesce(jsonb_agg(jsonb_build_object('date',m.item->'date','reference',m.item->'reference',
        'party',m.item->'party','direction',m.item->'direction','quantity',(m.item->>'quantity')::numeric,
        'balance',(m.item->>'balance')::numeric) order by m.position),'[]'::jsonb)
      from jsonb_array_elements(movements) with ordinality m(item,position)
    )) end order by category,page),'[]'::jsonb) into clean
  from jsonb_to_recordset(p_entries) as x(category text,page integer,name text,unit text,balance numeric,existing numeric, movements jsonb);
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
      (e->>'balance')::numeric balance,(e->>'existing')::numeric existing,e->'movements' movements
    from snapshot s cross join lateral jsonb_array_elements(s.entries) e
    where e->>'category'<>'library' or not exists(select 1 from library l where (l.created_at,l.id)>(s.created_at,s.id))
    union all
    select q.created_at,q.id,e->>'category',(e->>'page')::integer,e->>'name',e->>'unit',
      (e->>'balance')::numeric,(e->>'existing')::numeric,e->'movements'
    from public.school_register_submissions q join allowed a on q.school_code=a.code
    cross join lateral jsonb_array_elements(q.entries) e
    where not q.snapshot
      and not exists(select 1 from snapshot s where (s.created_at,s.id)>=(q.created_at,q.id))
      and (e->>'category'<>'library' or not exists(select 1 from library l where (l.created_at,l.id)>=(q.created_at,q.id)))
    union all
    select i.created_at,i.id,e->>'category',row_number() over (partition by e->>'category' order by pos)::integer,
      e->>'name','',(e->>'balance')::numeric,(e->>'existing')::numeric,null::jsonb
    from inventory i cross join lateral jsonb_array_elements(i.items) with ordinality as items(e,pos)
    union all
    select l.created_at,l.id,'library',(e->>'serial')::integer,e->>'title','نسخة',1,
      case when nullif(e->>'outgoingNumber','') is not null or nullif(e->>'outgoingDate','') is not null then 0 else 1 end,null::jsonb
    from library l cross join lateral jsonb_array_elements(l.items) e
    where not exists(select 1 from snapshot s where (s.created_at,s.id)>=(l.created_at,l.id))
  ), latest as (
    select distinct on (category,page) * from source_rows where page is not null
    order by category,page,created_at desc,id desc
  ), visible as (
    select l.* from latest l where not exists (
      select 1 from public.school_register_page_deletions d join allowed a on a.code=d.school_code
      where d.category=l.category and (d.page=0 or d.page=l.page) and (d.created_at,d.id)>=(l.created_at,l.id)
    )
  ), filtered as (
    select category,page,name,unit,balance,existing,movements from visible
    where (p_category is null or category=p_category)
      and (nullif(btrim(p_search),'') is null or strpos(lower(name),lower(btrim(p_search)))>0
        or page::text=btrim(p_search))
    order by category,page
  )
  select jsonb_build_object('rows',coalesce((
      select jsonb_agg(jsonb_strip_nulls(to_jsonb(page_rows)) order by category,page)
      from (select * from filtered limit 100 offset greatest(coalesce(p_offset,0),0)) page_rows
    ),'[]'::jsonb),
    'has_source',exists(select 1 from snapshot) or exists(select 1 from inventory)
      or exists(select 1 from library) or exists(select 1 from source_rows)
      or exists(select 1 from public.school_register_page_deletions d join allowed a on a.code=d.school_code),
    'total',(select count(*) from filtered),
    'categories',coalesce((select jsonb_object_agg(category,row_count)
      from (select category,count(*) row_count from visible group by category) counts),'{}'::jsonb));
$$;
