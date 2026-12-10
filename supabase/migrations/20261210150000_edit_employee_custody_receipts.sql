alter table public.directorate_employee_receipts
  add column revision integer not null default 0;

create function public.save_directorate_employee_receipt(
  p_id uuid,p_details jsonb,p_entries jsonb,p_expected_revision integer
) returns void language plpgsql security definer set search_path='' as $$
declare
  staff public.directorate_staff%rowtype;
  saved public.directorate_employee_receipts%rowtype;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() for share;
  if not found or staff.duty not in ('head','custody') then
    raise exception 'Custody access denied' using errcode='42501';
  end if;
  if p_id is null or jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_entries) is distinct from 'array'
    or length(btrim(coalesce(p_details->>'employee',''))) not between 1 and 150 or jsonb_array_length(p_entries) not between 1 and 100
    or octet_length(p_details::text)>4000 or octet_length(p_entries::text)>100000 then
    raise exception 'Invalid employee receipt' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_entries) as x(material text,quantity numeric)
    where length(btrim(coalesce(material,''))) not between 1 and 250 or quantity is null or quantity not between 0.001 and 1000000000)
    then raise exception 'Invalid receipt material' using errcode='22023';
  end if;
  if p_expected_revision is null then
    insert into public.directorate_employee_receipts(id,directorate_code,created_by,details,entries)
      values(p_id,staff.directorate_code,auth.uid(),p_details,p_entries) on conflict(id) do nothing;
  end if;
  select * into saved from public.directorate_employee_receipts
    where id=p_id and directorate_code=staff.directorate_code for update;
  if p_expected_revision is null then
    if saved.created_by is distinct from auth.uid() or saved.details is distinct from p_details or saved.entries is distinct from p_entries then
      raise exception 'Receipt ID conflict' using errcode='23505';
    end if;
    return;
  end if;
  if not found then raise exception 'Receipt unavailable' using errcode='42501'; end if;
  if saved.details=p_details and saved.entries=p_entries then return; end if;
  if saved.revision<>p_expected_revision then
    raise exception 'Receipt changed since it was opened' using errcode='40001';
  end if;
  update public.directorate_employee_receipts set details=p_details, entries=p_entries, revision=saved.revision+1 where id=p_id;
end;
$$;

create or replace function public.save_directorate_employee_receipt(p_id uuid,p_details jsonb,p_entries jsonb)
returns void language sql security invoker set search_path='' as $$
  select public.save_directorate_employee_receipt(p_id,p_details,p_entries,null);
$$;

revoke all on function public.save_directorate_employee_receipt(uuid,jsonb,jsonb,integer) from public,anon;
grant execute on function public.save_directorate_employee_receipt(uuid,jsonb,jsonb,integer) to authenticated;

create function public.delete_directorate_employee_receipt(p_id uuid,p_expected_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare staff public.directorate_staff%rowtype;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() and duty in ('head','custody') for share;
  if not found then raise exception 'Custody access denied' using errcode='42501'; end if;
  delete from public.directorate_employee_receipts
    where id=p_id and directorate_code=staff.directorate_code and revision=p_expected_revision;
  if not found and exists (
    select 1 from public.directorate_employee_receipts where id=p_id and directorate_code=staff.directorate_code
  ) then raise exception 'Receipt changed since it was opened' using errcode='40001'; end if;
end;
$$;
revoke all on function public.delete_directorate_employee_receipt(uuid,integer) from public,anon;
grant execute on function public.delete_directorate_employee_receipt(uuid,integer) to authenticated;
