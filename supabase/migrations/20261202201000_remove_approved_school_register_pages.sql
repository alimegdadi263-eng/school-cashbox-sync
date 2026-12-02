alter table public.directorate_school_register add column removed_at timestamptz;

create policy show_live_approved_register_pages on public.directorate_school_register
as restrictive for select to authenticated using (removed_at is null);

create table public.directorate_school_register_removals (
  id bigint generated always as identity primary key,
  removed_at timestamptz not null default clock_timestamp(),
  removed_by uuid not null,
  school_code text not null,
  category text not null,
  page integer not null,
  source_id uuid not null,
  material jsonb not null
);
alter table public.directorate_school_register_removals enable row level security;
revoke all on public.directorate_school_register_removals from public,anon,authenticated;

create function public.remove_approved_school_register_page(p_school text,p_category text,p_page integer,p_source uuid)
returns void language plpgsql security definer set search_path='' as $$
declare entry public.directorate_school_register%rowtype;
begin
  if not exists (
    select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=p_school and s.user_id=auth.uid() and s.duty in ('head','records')
  ) then raise exception 'Register access denied' using errcode='42501'; end if;
  select * into entry from public.directorate_school_register
    where school_code=p_school and category=p_category and page=p_page for update;
  if not found or entry.source_id is distinct from p_source then
    raise exception 'Register page changed' using errcode='40001';
  end if;
  if entry.removed_at is not null then return; end if;
  update public.directorate_school_register set removed_at=clock_timestamp()
    where school_code=p_school and category=p_category and page=p_page;
  insert into public.directorate_school_register_removals(removed_by,school_code,category,page,source_id,material)
    values(auth.uid(),p_school,p_category,p_page,p_source,entry.material);
end; $$;
revoke all on function public.remove_approved_school_register_page(text,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.remove_approved_school_register_page(text,text,integer,uuid) to authenticated;

create or replace function public.approve_school_register_pages(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare incoming public.school_register_submissions%rowtype;
begin
  select q.* into incoming from public.school_register_submissions q
  join public.inventory_schools c on c.code=q.school_code
  join public.directorate_staff s on s.directorate_code=c.directorate_code
  where q.id=p_id and s.user_id=auth.uid() and s.duty in ('head','records') for update of q;
  if not found then raise exception 'Approval access denied' using errcode='42501'; end if;
  if incoming.approved_at is not null then return; end if;
  if incoming.rejected_at is not null then raise exception 'Submission already rejected' using errcode='55000'; end if;
  insert into public.directorate_school_register as r(school_code,category,page,material,source_id,source_created_at)
  select incoming.school_code,item->>'category',(item->>'page')::integer,item,incoming.id,incoming.created_at
  from jsonb_array_elements(incoming.entries) as item
  order by item->>'category',(item->>'page')::integer
  on conflict(school_code,category,page) do update
    set material=excluded.material,source_id=excluded.source_id,source_created_at=excluded.source_created_at,removed_at=null
    where (excluded.source_created_at,excluded.source_id)>(r.source_created_at,r.source_id) and (r.removed_at is null or excluded.source_created_at>r.removed_at);
  update public.school_register_submissions set approved_at=clock_timestamp(),approved_by=auth.uid() where id=incoming.id;
end; $$;
