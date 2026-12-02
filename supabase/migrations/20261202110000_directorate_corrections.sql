create table public.directorate_movement_audit (
  id bigint generated always as identity primary key,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null,
  operation text not null check (operation in ('edit','delete')),
  old_movement jsonb not null,
  old_counterpart jsonb
);
alter table public.directorate_movement_audit enable row level security;
revoke all on public.directorate_movement_audit from public, anon, authenticated;

alter table public.directorate_movements add column revision_at timestamptz;

alter policy directorate_material_visible on public.directorate_materials using (
  exists (select 1 from public.directorate_staff s where s.directorate_code = directorate_materials.directorate_code
    and (s.duty = desk or s.duty = 'head'))
);

create function public.correct_directorate_movement(
  p_id uuid, p_expected timestamptz, p_delete boolean,
  p_date date default null, p_reference text default null, p_party text default null, p_quantity numeric default null,
  p_serial_from bigint default null, p_serial_to bigint default null, p_signed_by text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  original public.directorate_movements%rowtype;
  counterpart public.directorate_movements%rowtype;
  material public.directorate_materials%rowtype;
  staff public.directorate_staff%rowtype;
  affected uuid[];
  quantity_field numeric;
begin
  if p_delete is null then raise exception 'Invalid correction' using errcode = '22023'; end if;
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or staff.duty not in ('custody','supplies') then
    raise exception 'Correction access denied' using errcode = '42501';
  end if;
  select m.* into material from public.directorate_materials m
    join public.directorate_movements v on v.material_id = m.id
    where v.id = p_id and v.parent_id is null and m.directorate_code = staff.directorate_code and m.desk = staff.duty
    for update of m;
  if not found then raise exception 'Movement unavailable' using errcode = '42501'; end if;
  select * into original from public.directorate_movements where id = p_id and material_id = material.id;
  if not found or coalesce(original.revision_at, original.recorded_at) is distinct from p_expected then
    raise exception 'Movement was changed' using errcode = '40001';
  end if;
  select * into counterpart from public.directorate_movements where parent_id = original.id;
  if counterpart.id is not null then
    perform 1 from public.directorate_materials where id = counterpart.material_id for update;
  end if;
  affected := array[original.material_id, counterpart.material_id];
  insert into public.directorate_movement_audit (changed_by,operation,old_movement,old_counterpart)
    values (auth.uid(),case when p_delete then 'delete' else 'edit' end,to_jsonb(original),
      case when counterpart.id is not null then to_jsonb(counterpart) end);
  delete from public.directorate_movements where parent_id = original.id;
  delete from public.directorate_movements where id = original.id;
  if not p_delete then
    quantity_field := case when material.register = 'licenses' then 1 else p_quantity end;
    perform public.post_directorate_movement(
      original.id,original.material_id,original.direction,p_date,p_reference,p_party,quantity_field,
      p_serial_from,p_serial_to,p_signed_by,original.school_code,counterpart.material_id
    );
    update public.directorate_movements set recorded_at = original.recorded_at, created_by = original.created_by,
      revision_at = clock_timestamp() where id = original.id;
    if counterpart.id is not null then
      update public.directorate_movements set id = counterpart.id, recorded_at = counterpart.recorded_at,
        created_by = counterpart.created_by, revision_at = clock_timestamp() where parent_id = original.id;
    end if;
  end if;

  if exists (
    select 1 from (
      select sum(case when v.direction = 'receive' then v.quantity else -v.quantity end)
        over (partition by v.material_id order by v.recorded_at,v.id rows unbounded preceding) as balance
      from public.directorate_movements v where v.material_id = any(affected)
    ) x where x.balance < 0
  ) then raise exception 'Correction would make a register balance negative' using errcode = '23514'; end if;

  if material.register = 'licenses' and exists (
    select 1 from public.directorate_movements v where v.material_id = material.id and v.direction = 'issue'
    and not exists (select 1 from public.directorate_movements r where r.material_id = v.material_id and r.direction = 'receive'
      and r.serial_from <= v.serial_from and r.serial_to >= v.serial_to
      and (r.recorded_at,r.id) < (v.recorded_at,v.id))
  ) then raise exception 'Correction would invalidate an issued serial range' using errcode = '23514'; end if;
end;
$$;

revoke all on function public.correct_directorate_movement(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text)
  from public, anon, authenticated;
grant execute on function public.correct_directorate_movement(uuid,timestamptz,boolean,date,text,text,numeric,bigint,bigint,text)
  to authenticated;
