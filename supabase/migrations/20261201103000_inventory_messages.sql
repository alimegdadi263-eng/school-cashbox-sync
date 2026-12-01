alter table public.inventory_reports drop constraint inventory_reports_kind_check;
alter table public.inventory_reports add constraint inventory_reports_kind_check
  check (kind in ('inventory', 'feedback', 'request', 'reply', 'school_message', 'directorate_message'));

create or replace function public.send_inventory_report(
  report_id uuid, target_school text, report_kind text, report_note text,
  report_items jsonb, reply_to uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  membership public.inventory_members%rowtype;
  saved public.inventory_reports%rowtype;
  clean_items jsonb := '[]';
begin
  select * into membership from public.inventory_members where user_id = auth.uid();
  if not found or not exists (
    select 1 from public.inventory_schools s where s.code = target_school
      and (s.code = membership.school_code or s.directorate_code = membership.directorate_code)
  ) then
    raise exception 'Inventory access denied' using errcode = '42501';
  end if;

  if report_kind is null or
    (membership.school_code is not null and report_kind not in ('inventory', 'reply', 'school_message')) or
    (membership.directorate_code is not null and report_kind not in ('feedback', 'request', 'directorate_message')) then
    raise exception 'Invalid report kind' using errcode = '22023';
  end if;

  if (report_kind in ('reply', 'feedback') and reply_to is null) or
    (reply_to is not null and not exists (
      select 1 from public.inventory_reports r where r.id = reply_to and r.school_code = target_school
      and case report_kind
        when 'reply' then r.kind in ('request', 'feedback')
        when 'school_message' then r.kind = 'directorate_message'
        when 'directorate_message' then r.kind = 'school_message'
        when 'feedback' then r.kind in ('inventory', 'reply')
        when 'inventory' then r.kind in ('request', 'feedback')
        else false
      end
    )) then
    raise exception 'Invalid related report' using errcode = '22023';
  end if;

  if report_kind = 'inventory' then
    if jsonb_typeof(report_items) is distinct from 'array' then
      raise exception 'Invalid inventory' using errcode = '22023';
    end if;
    if jsonb_array_length(report_items) > 5000 or octet_length(report_items::text) > 4000000 then
      raise exception 'Inventory too large' using errcode = '22023';
    end if;

    if exists (
      select 1 from jsonb_to_recordset(report_items) as i(
        category text, name text, balance numeric, existing numeric, shortage numeric, surplus numeric, disposal numeric
      )
      where category is null or name is null or length(trim(name)) not between 1 and 250
        or category not in ('sports', 'vocational', 'furniture', 'computers', 'physics_lab', 'biology_lab', 'chemistry_lab', 'textbooks', 'other')
        or balance is null or existing is null or shortage is null or surplus is null or disposal is null
        or least(balance, existing, shortage, surplus, disposal) < 0
        or greatest(balance, existing, shortage, surplus, disposal) > 1000000000
    ) then
      raise exception 'Invalid inventory item' using errcode = '22023';
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
      'category', category, 'name', trim(name), 'balance', balance, 'existing', existing,
      'shortage', shortage, 'surplus', surplus, 'disposal', disposal
    )), '[]') into clean_items from jsonb_to_recordset(report_items) as i(
      category text, name text, balance numeric, existing numeric, shortage numeric, surplus numeric, disposal numeric
    );
  elsif length(trim(coalesce(report_note, ''))) = 0 then
    raise exception 'Report text is required' using errcode = '22023';
  end if;

  insert into public.inventory_reports (id, school_code, sender_id, kind, parent_id, note, items)
  values (report_id, target_school, auth.uid(), report_kind, reply_to, trim(coalesce(report_note, '')), clean_items)
  on conflict (id) do nothing;
  select * into saved from public.inventory_reports where id = report_id;
  if saved.sender_id is distinct from auth.uid() or saved.school_code is distinct from target_school
    or saved.kind is distinct from report_kind or saved.note is distinct from trim(coalesce(report_note, ''))
    or saved.parent_id is distinct from reply_to or saved.items is distinct from clean_items then
    raise exception 'Report ID conflict' using errcode = '23505';
  end if;
  return report_id;
end;
$$;
