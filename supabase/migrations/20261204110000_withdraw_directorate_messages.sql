alter table public.education_circulars
  add column withdrawn_at timestamptz,
  add column withdrawn_by uuid;

alter table public.inventory_reports add column is_education_circular boolean not null default false;
update public.inventory_reports r set is_education_circular=true
  where exists(select 1 from public.education_circular_deliveries d where d.report_id=r.id);

create function public.mark_education_circular_report()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.inventory_reports set is_education_circular=true where id=new.report_id;
  return new;
end; $$;
revoke all on function public.mark_education_circular_report() from public,anon,authenticated;
create trigger mark_education_circular_report after insert on public.education_circular_deliveries
  for each row execute function public.mark_education_circular_report();

create policy education_circular_active on public.education_circulars
  as restrictive for select to authenticated using (withdrawn_at is null);

create function public.withdraw_education_circular(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); scope_code text := public.education_director_code(); stamp timestamptz := clock_timestamp();
begin
  if scope_code is null or not exists (
    select 1 from public.education_circulars where id=p_id and directorate_code=scope_code for update
  ) then raise exception 'Circular unavailable' using errcode='42501'; end if;
  update public.education_circulars set withdrawn_at=stamp,withdrawn_by=caller
    where id=p_id and withdrawn_at is null;
  update public.inventory_reports r set removed_at=stamp,removed_by=caller
    from public.education_circular_deliveries d where d.circular_id=p_id and d.report_id=r.id and r.removed_at is null;
end; $$;

create function public.withdraw_inventory_message(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid();
begin
  update public.inventory_reports r set removed_at=coalesce(r.removed_at,clock_timestamp()),
    removed_by=case when r.removed_at is null then caller else r.removed_by end
  where r.id=p_id and r.kind in ('directorate_message','school_message')
    and not exists(select 1 from public.education_circular_deliveries d where d.report_id=r.id)
    and ((r.kind='school_message' and r.sender_id=caller and exists(
      select 1 from public.inventory_members m where m.user_id=caller and m.school_code=r.school_code
    )) or (r.kind='directorate_message' and exists(
      select 1 from public.inventory_schools s where s.code=r.school_code and (
        exists(select 1 from public.directorate_staff d where d.user_id=caller and d.duty='head'
          and d.directorate_code=s.directorate_code)
        or (r.sender_id=caller and exists(select 1 from public.inventory_members m
          where m.user_id=caller and m.directorate_code=s.directorate_code))
      )
    )));
  if not found then raise exception 'Message unavailable' using errcode='42501'; end if;
end; $$;

revoke all on function public.withdraw_education_circular(uuid) from public,anon,authenticated;
grant execute on function public.withdraw_education_circular(uuid) to authenticated;
revoke all on function public.withdraw_inventory_message(uuid) from public,anon,authenticated;
grant execute on function public.withdraw_inventory_message(uuid) to authenticated;
