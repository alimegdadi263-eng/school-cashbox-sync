alter table public.school_register_submissions
  add column rejected_at timestamptz,
  add column rejected_by uuid,
  add column rejection_reason text,
  add constraint school_register_one_decision check (approved_at is null or rejected_at is null),
  add constraint school_register_rejection_reason check (
    (rejected_at is null and rejection_reason is null) or
    (rejected_at is not null and length(btrim(coalesce(rejection_reason,''))) between 1 and 500)
  );

create function public.reject_school_register_pages(p_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare incoming public.school_register_submissions%rowtype;
begin
  select q.* into incoming from public.school_register_submissions q
  join public.inventory_schools c on c.code=q.school_code
  join public.directorate_staff s on s.directorate_code=c.directorate_code
  where q.id=p_id and s.user_id=auth.uid() and s.duty in ('head','records') for update of q;
  if not found then raise exception 'Review access denied' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;
  if incoming.approved_at is not null then raise exception 'Submission already approved' using errcode='55000'; end if;
  if incoming.rejected_at is not null then
    if incoming.rejection_reason=btrim(p_reason) then return; end if;
    raise exception 'Submission already rejected' using errcode='55000';
  end if;
  update public.school_register_submissions set rejected_at=clock_timestamp(),rejected_by=auth.uid(),
    rejection_reason=btrim(p_reason) where id=incoming.id;
end; $$;
revoke all on function public.reject_school_register_pages(uuid,text) from public,anon,authenticated;
grant execute on function public.reject_school_register_pages(uuid,text) to authenticated;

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
    set material=excluded.material,source_id=excluded.source_id,source_created_at=excluded.source_created_at
    where (excluded.source_created_at,excluded.source_id)>(r.source_created_at,r.source_id);
  update public.school_register_submissions set approved_at=clock_timestamp(),approved_by=auth.uid() where id=incoming.id;
end; $$;

create or replace function public.list_pending_school_registers()
returns table(school_code text,pending bigint)
language sql stable security invoker set search_path='' as $$
  select q.school_code,count(*) from public.school_register_submissions q
  where q.approved_at is null and q.rejected_at is null and exists (
    select 1 from public.inventory_schools c join public.directorate_staff s on s.directorate_code=c.directorate_code
    where c.code=q.school_code and s.user_id=(select auth.uid()) and s.duty in ('head','records')
  ) group by q.school_code;
$$;
