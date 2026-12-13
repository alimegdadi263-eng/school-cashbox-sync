create function public.send_custody_transfer(p_id uuid,p_material uuid,p_date date,p_reference text,p_quantity numeric,
  p_serial_from bigint default null,p_serial_to bigint default null,p_signed_by text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare staff public.directorate_staff%rowtype;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() and duty in ('supplies','head') for share;
  if not found then raise exception 'Supplies access denied' using errcode='42501'; end if;
  perform 1 from public.directorate_materials where id=p_material and directorate_code=staff.directorate_code
    and desk='supplies' for update;
  if not found then raise exception 'Transfer source unavailable' using errcode='42501'; end if;
  if exists (
    select 1 from public.directorate_movements v
    where v.id=p_id and v.material_id=p_material and v.created_by=auth.uid() and v.direction='issue'
      and v.party='عهدة المديرية — بانتظار تحديد الصفحة' and v.posted_on=p_date and v.reference=btrim(p_reference)
      and v.serial_from is not distinct from p_serial_from and v.serial_to is not distinct from p_serial_to
      and v.signed_by is not distinct from nullif(btrim(p_signed_by),'')
      and v.quantity=case when p_serial_from is null then p_quantity else p_serial_to-p_serial_from+1 end
      and exists(select 1 from public.directorate_movements c where c.parent_id=v.id)
  ) then return; end if;
  perform public.post_directorate_movement(p_id,p_material,'issue',p_date,p_reference,
    'عهدة المديرية — بانتظار تحديد الصفحة',p_quantity,p_serial_from,p_serial_to,p_signed_by);
end;
$$;

create function public.list_pending_custody_transfers()
returns table(id uuid, material_name text, unit text, quantity numeric, reference text, posted_on date, expected timestamptz,
  source_register text, serial_from bigint, serial_to bigint)
language sql stable security definer set search_path = '' as $$
  select v.id,m.name,m.unit,v.quantity,v.reference,v.posted_on,coalesce(v.revision_at,v.recorded_at),m.register,v.serial_from,v.serial_to
  from public.directorate_staff s
  join public.directorate_materials m on m.directorate_code=s.directorate_code
  join public.directorate_movements v on v.material_id=m.id
  where s.user_id=auth.uid() and s.duty in ('custody','head') and m.desk='supplies'
    and v.direction='issue' and v.party='عهدة المديرية — بانتظار تحديد الصفحة' and v.parent_id is null
    and not exists(select 1 from public.directorate_movements child where child.parent_id=v.id)
  order by v.posted_on desc,v.recorded_at desc,v.id;
$$;

create function public.receive_custody_transfer(p_id uuid,p_expected timestamptz,p_material uuid,p_reference text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  staff public.directorate_staff%rowtype;
  source public.directorate_materials%rowtype;
  destination public.directorate_materials%rowtype;
  outgoing public.directorate_movements%rowtype;
  existing public.directorate_movements%rowtype;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() and duty in ('custody','head') for share;
  if not found then raise exception 'Custody access denied' using errcode='42501'; end if;
  if length(btrim(coalesce(p_reference,''))) not between 1 and 150 then
    raise exception 'Invalid receipt reference' using errcode='22023';
  end if;
  select m.* into source from public.directorate_materials m join public.directorate_movements v on v.material_id=m.id
  where v.id=p_id and m.directorate_code=staff.directorate_code and m.desk='supplies' for update of m;
  if not found then raise exception 'Transfer unavailable' using errcode='42501'; end if;
  select * into outgoing from public.directorate_movements where id=p_id and material_id=source.id;
  if not found or outgoing.direction<>'issue' or outgoing.party<>'عهدة المديرية — بانتظار تحديد الصفحة' or outgoing.parent_id is not null
    or coalesce(outgoing.revision_at,outgoing.recorded_at) is distinct from p_expected then
    raise exception 'Transfer changed' using errcode='40001';
  end if;
  select * into existing from public.directorate_movements where parent_id=p_id;
  if found then
    if existing.material_id=p_material and existing.reference=btrim(p_reference) then return; end if;
    raise exception 'Transfer already received' using errcode='40001';
  end if;
  select * into destination from public.directorate_materials where id=p_material and directorate_code=staff.directorate_code
    and desk='custody' and (register='licenses')=(source.register='licenses')
    and name=source.name and unit=source.unit for update;
  if not found then raise exception 'Matching custody material required' using errcode='22023'; end if;
  if destination.register='licenses' and exists (
    select 1 from public.directorate_movements v where v.material_id=destination.id and v.direction='receive'
      and v.serial_from<=outgoing.serial_to and v.serial_to>=outgoing.serial_from
  ) then raise exception 'Serial range already recorded' using errcode='23505'; end if;
  insert into public.directorate_movements(id,material_id,direction,posted_on,reference,party,quantity,parent_id,created_by,serial_from,serial_to)
    values(gen_random_uuid(),destination.id,'receive',outgoing.posted_on,btrim(p_reference),'مستودع لوازم المديرية',
      outgoing.quantity,p_id,auth.uid(),outgoing.serial_from,outgoing.serial_to);
end;
$$;
revoke all on function public.send_custody_transfer(uuid,uuid,date,text,numeric,bigint,bigint,text),public.list_pending_custody_transfers(),
  public.receive_custody_transfer(uuid,timestamptz,uuid,text) from public,anon;
grant execute on function public.send_custody_transfer(uuid,uuid,date,text,numeric,bigint,bigint,text),public.list_pending_custody_transfers(),
  public.receive_custody_transfer(uuid,timestamptz,uuid,text) to authenticated;

-- Keep correction of linked movements compatible with the receiving register.
create or replace function public.post_directorate_movement(
  p_id uuid,p_material uuid,p_direction text,p_date date,p_reference text,p_party text,p_quantity numeric,
  p_serial_from bigint default null,p_serial_to bigint default null,p_signed_by text default null,
  p_school text default null,p_custody_material uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  staff public.directorate_staff%rowtype;
  material public.directorate_materials%rowtype;
  custody public.directorate_materials%rowtype;
  existing public.directorate_movements%rowtype;
  balance numeric;
  custody_balance numeric;
  party_name text := btrim(p_party);
  move_quantity numeric := p_quantity;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or staff.duty not in ('custody','supplies','head') then
    raise exception 'Movement access denied' using errcode = '42501';
  end if;
  select * into material from public.directorate_materials where id = p_material
    and directorate_code = staff.directorate_code and (desk = staff.duty or staff.duty = 'head') for update;
  if not found then raise exception 'Material access denied' using errcode = '42501'; end if;
  if p_direction is null or p_direction not in ('receive','issue','dispose')
    or p_date is null
    or (p_direction = 'dispose' and (material.desk <> 'custody' or material.register = 'licenses'))
    or (p_school is not null and (material.desk <> 'supplies' or p_custody_material is not null))
    or (p_custody_material is not null and (material.desk <> 'supplies' or (p_direction <> 'issue' and material.register <> 'furniture'))) then
    raise exception 'Invalid movement route' using errcode = '22023';
  end if;
  if p_school is not null then
    select name into party_name from public.inventory_schools where code = p_school and directorate_code = staff.directorate_code;
    if not found then raise exception 'School access denied' using errcode = '42501'; end if;
  end if;
  if p_custody_material is not null then
    select * into custody from public.directorate_materials where id = p_custody_material
      and directorate_code = staff.directorate_code and desk = 'custody' and (register = 'licenses') = (material.register = 'licenses')
      and (p_direction = 'issue' or register = 'furniture')
      and name = material.name and unit = material.unit for update;
    if not found then raise exception 'Matching custody material required' using errcode = '22023'; end if;
    party_name := 'عهدة المديرية';
  end if;
  if material.register = 'licenses' then
    if p_serial_from is null or p_serial_to is null or p_serial_from < 0
      or p_serial_to < p_serial_from or p_serial_to > 999999999999
      or p_serial_to - p_serial_from >= 1000000000 or length(btrim(coalesce(p_signed_by,''))) > 150 then
      raise exception 'Invalid serial range' using errcode = '22023';
    end if;
    move_quantity := (p_serial_to - p_serial_from + 1)::integer;
  elsif p_serial_from is not null or p_serial_to is not null or p_signed_by is not null then
    raise exception 'Serial fields apply to licenses' using errcode = '22023';
  end if;
  select * into existing from public.directorate_movements where id = p_id;
  if found then
    if existing.created_by = auth.uid() and existing.material_id = p_material and existing.direction = p_direction
      and existing.posted_on = p_date and existing.reference = btrim(p_reference) and existing.party = party_name
      and existing.quantity = move_quantity and existing.school_code is not distinct from p_school
      and existing.serial_from is not distinct from p_serial_from and existing.serial_to is not distinct from p_serial_to
      and existing.signed_by is not distinct from nullif(btrim(p_signed_by),'')
      and p_custody_material is not distinct from
        (select cm.material_id from public.directorate_movements cm where cm.parent_id = p_id) then
      return;
    end if;
    raise exception 'Movement ID conflict' using errcode = '23505';
  end if;
  if material.register = 'licenses' and (
    (p_direction = 'receive' and exists (select 1 from public.directorate_movements m where m.material_id = p_material
      and m.direction = 'receive' and m.serial_from <= p_serial_to and m.serial_to >= p_serial_from))
    or (p_direction = 'issue' and (
      not exists (select 1 from public.directorate_movements m where m.material_id = p_material
        and m.direction = 'receive' and m.serial_from <= p_serial_from and m.serial_to >= p_serial_to)
      or exists (select 1 from public.directorate_movements m where m.material_id = p_material
        and m.direction = 'issue' and m.serial_from <= p_serial_to and m.serial_to >= p_serial_from)))
  ) then raise exception 'Serial range unavailable or already recorded' using errcode = '22023'; end if;
  select coalesce(sum(case when direction = 'receive' then quantity else -quantity end),0) into balance
    from public.directorate_movements where material_id = p_material;
  if move_quantity is null or move_quantity <= 0 or move_quantity > 1000000000 or scale(trim_scale(move_quantity)) > 3 or (p_direction <> 'receive' and move_quantity > balance) then
    raise exception 'Insufficient inventory' using errcode = '23514';
  end if;
  if p_custody_material is not null and custody.register = 'licenses' and exists (
    select 1 from public.directorate_movements v where v.material_id = custody.id and v.direction = 'receive'
      and v.serial_from <= p_serial_to and v.serial_to >= p_serial_from
  ) then raise exception 'Serial range already in custody' using errcode = '23514'; end if;
  if p_custody_material is not null and p_direction = 'receive' then
    select coalesce(sum(case when direction = 'receive' then quantity else -quantity end),0) into custody_balance
      from public.directorate_movements where material_id = p_custody_material;
    if move_quantity > custody_balance then
      raise exception 'Insufficient custody inventory' using errcode = '23514';
    end if;
  end if;
  insert into public.directorate_movements (id,material_id,direction,posted_on,reference,party,quantity,serial_from,serial_to,signed_by,school_code,created_by)
    values (p_id,p_material,p_direction,p_date,btrim(p_reference),party_name,move_quantity,p_serial_from,p_serial_to,nullif(btrim(p_signed_by),''),p_school,auth.uid());
  if p_custody_material is not null then
    insert into public.directorate_movements (id,material_id,direction,posted_on,reference,party,quantity,parent_id,created_by,custody_document_pending,serial_from,serial_to)
      values (gen_random_uuid(),p_custody_material,case when p_direction = 'issue' then 'receive' else 'issue' end,p_date,'بانتظار رقم المستند','مستودع لوازم المديرية',move_quantity,p_id,auth.uid(),true,p_serial_from,p_serial_to);
  end if;
end;
$$;

create or replace function public.correct_directorate_movement_base(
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
  if not found or staff.duty not in ('custody','supplies','head') then
    raise exception 'Correction access denied' using errcode = '42501';
  end if;
  select m.* into material from public.directorate_materials m
    join public.directorate_movements v on v.material_id = m.id
    where v.id = p_id and v.parent_id is null and m.directorate_code = staff.directorate_code and (m.desk = staff.duty or staff.duty = 'head')
    for update of m;
  if not found then raise exception 'Movement unavailable' using errcode = '42501'; end if;
  select * into original from public.directorate_movements where id = p_id and material_id = material.id;
  if not found or coalesce(original.revision_at, original.recorded_at) is distinct from p_expected then
    raise exception 'Movement was changed' using errcode = '40001';
  end if;
  select * into counterpart from public.directorate_movements where parent_id = original.id;
  if counterpart.id is not null then
    perform 1 from public.directorate_materials where id = counterpart.material_id for update;
    select * into counterpart from public.directorate_movements where parent_id = original.id;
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
        created_by = counterpart.created_by, reference = counterpart.reference, custody_document_pending = counterpart.custody_document_pending, revision_at = clock_timestamp() where parent_id = original.id;
    end if;
  end if;

  if exists (
    select 1 from (
      select sum(case when v.direction = 'receive' then v.quantity else -v.quantity end)
        over (partition by v.material_id order by v.recorded_at,v.id rows unbounded preceding) as balance
      from public.directorate_movements v where v.material_id = any(affected)
    ) x where x.balance < 0
  ) then raise exception 'Correction would make a register balance negative' using errcode = '23514'; end if;

  if exists (
    select 1 from public.directorate_movements v join public.directorate_materials page on page.id=v.material_id
    where v.material_id=any(affected) and page.register='licenses' and v.direction='issue'
    and not exists (select 1 from public.directorate_movements r where r.material_id = v.material_id and r.direction = 'receive'
      and r.serial_from <= v.serial_from and r.serial_to >= v.serial_to
      and (r.recorded_at,r.id) < (v.recorded_at,v.id))
  ) then raise exception 'Correction would invalidate an issued serial range' using errcode = '23514'; end if;
end;
$$;
