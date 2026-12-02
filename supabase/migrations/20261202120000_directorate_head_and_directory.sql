create table public.directorate_school_directory (
  directorate_code text not null,
  list_order integer not null,
  name text not null,
  primary key (directorate_code,list_order),
  unique (directorate_code,name)
);

alter table public.directorate_school_directory enable row level security;
revoke all on public.directorate_school_directory from public, anon, authenticated;
grant select on public.directorate_school_directory to authenticated;

create policy directorate_directory_read on public.directorate_school_directory for select to authenticated
  using (public.has_role((select auth.uid()), 'admin') or exists (
    select 1 from public.directorate_staff s where s.directorate_code = directorate_school_directory.directorate_code
    and s.duty in ('head','records')
  ));

insert into public.directorate_school_directory(directorate_code,list_order,name) values
  ('DIRECTORATE-01', 1, 'ابسر ابو علي الاساسيه المختلطه'),
  ('DIRECTORATE-01', 2, 'الخراج الأساسية المختلطة'),
  ('DIRECTORATE-01', 3, 'الخراج الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 4, 'الخراج الثانويه المختلطة'),
  ('DIRECTORATE-01', 5, 'الشهيد محمد زيد العزام الاساسية المختلطة'),
  ('DIRECTORATE-01', 6, 'الطيبة الاساسية المختلطة / مسائي سوريين'),
  ('DIRECTORATE-01', 7, 'الطيبة الاساسية للبنات'),
  ('DIRECTORATE-01', 8, 'الطيبة الاساسية للبنين'),
  ('DIRECTORATE-01', 9, 'الطيبة الثانوية الشاملة للبنات'),
  ('DIRECTORATE-01', 10, 'الطيبة الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 11, 'الطيبه الاساسية المختلطة'),
  ('DIRECTORATE-01', 12, 'الفاروق الاساسية للبنين'),
  ('DIRECTORATE-01', 13, 'المئوية الأردنية الأساسية المختلطة'),
  ('DIRECTORATE-01', 14, 'جويرية بنت الحارث الأساسية المختلطة'),
  ('DIRECTORATE-01', 15, 'حطين الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 16, 'حليمة السعدية الاساسية المختلطة'),
  ('DIRECTORATE-01', 17, 'حوفا الاساسية المختلطة'),
  ('DIRECTORATE-01', 18, 'حوفا الاساسيه للبنين'),
  ('DIRECTORATE-01', 19, 'دير السعنة الثانوية الشاملة للبنات'),
  ('DIRECTORATE-01', 20, 'دير السعنة الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 21, 'رابعه العدوية الأساسية المختلطة'),
  ('DIRECTORATE-01', 22, 'رقيه بنت الرسول الثانوية للبنات'),
  ('DIRECTORATE-01', 23, 'زبدة الوسطية الاساسية المختلطة'),
  ('DIRECTORATE-01', 24, 'صما أبو الطيور الأساسية المختلطة'),
  ('DIRECTORATE-01', 25, 'زبدة الوسطية الاساسية للبنين'),
  ('DIRECTORATE-01', 26, 'صما الثانوية المختلطة'),
  ('DIRECTORATE-01', 27, 'صما الاساسية المختلطة / مسائي سوريين'),
  ('DIRECTORATE-01', 28, 'صما الاساسية للبنات'),
  ('DIRECTORATE-01', 29, 'صما الثانوية الشاملة للبنات'),
  ('DIRECTORATE-01', 30, 'صما الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 31, 'صيدور الثانوية للبنين'),
  ('DIRECTORATE-01', 32, 'صيدور الثانوية المختلطة'),
  ('DIRECTORATE-01', 33, 'عائشة ام المؤمنين المختلطة'),
  ('DIRECTORATE-01', 34, 'عثمان بن عفان الاساسية للبنين'),
  ('DIRECTORATE-01', 35, 'علي بن ابي طالب الاساسية للبنين'),
  ('DIRECTORATE-01', 36, 'عين جالوت الاساسية المختلطة'),
  ('DIRECTORATE-01', 37, 'فاطمة الزهراء الثانوية المختلطة'),
  ('DIRECTORATE-01', 38, 'فاطمة الزهراء الثانوية المختلطة / مسائي سوريين'),
  ('DIRECTORATE-01', 39, 'قم الثانوية للبنات'),
  ('DIRECTORATE-01', 40, 'قم الاساسيه للبنين'),
  ('DIRECTORATE-01', 41, 'قميم الاساسية للبنين'),
  ('DIRECTORATE-01', 42, 'قميم الاساسيه المختلطه'),
  ('DIRECTORATE-01', 43, 'قميم الثانوية الشاملة للبنات'),
  ('DIRECTORATE-01', 44, 'قميم الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 45, 'كفر اسد الثانوية الشاملة للبنات'),
  ('DIRECTORATE-01', 46, 'كفراسد الاساسية المختلطة / مسائي سوريين'),
  ('DIRECTORATE-01', 47, 'كفراسد الاساسية للبنين'),
  ('DIRECTORATE-01', 48, 'كفراسد الاساسيه المختلطه'),
  ('DIRECTORATE-01', 49, 'كفراسد الثانوية الشاملة للبنين'),
  ('DIRECTORATE-01', 50, 'كفرعان الثانوية الشاملة المختلطه'),
  ('DIRECTORATE-01', 51, 'كفرعان الاساسية المختلطة'),
  ('DIRECTORATE-01', 52, 'كفرعان الثانوية للبنين'),
  ('DIRECTORATE-01', 53, 'مخربا الثانوية المختلطة'),
  ('DIRECTORATE-01', 54, 'مخربا الثانوية للبنين'),
  ('DIRECTORATE-01', 55, 'مكه الاساسية للبنين'),
  ('DIRECTORATE-01', 56, 'مندح الاساسية المختلطة'),
  ('DIRECTORATE-01', 57, 'مندح الاساسية للبنين'),
  ('DIRECTORATE-01', 58, 'ميمونة بنت الحارث الاساسية المختلطة'),
  ('DIRECTORATE-01', 59, 'ميمونة بنت الحارث الاساسية المختلطة مسائي سوريين'),
  ('DIRECTORATE-01', 60, 'نسيبة المازنية الاساسية المختلطة');

create function public.add_directorate_material(p_register text,p_page integer,p_name text,p_unit text,p_desk text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare staff public.directorate_staff%rowtype; new_id uuid;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or p_desk is null or p_desk not in ('custody','supplies') or staff.duty not in (p_desk,'head') then
    raise exception 'Register access denied' using errcode = '42501';
  end if;
  insert into public.directorate_materials (directorate_code,desk,register,page_no,name,unit)
    values (staff.directorate_code,p_desk,p_register,p_page,btrim(p_name),btrim(p_unit))
    returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.add_directorate_material(text,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.add_directorate_material(text,integer,text,text,text) to authenticated;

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
    or (p_custody_material is not null and (material.desk <> 'supplies' or material.register <> 'furniture')) then
    raise exception 'Invalid movement route' using errcode = '22023';
  end if;
  if p_school is not null then
    select name into party_name from public.inventory_schools where code = p_school and directorate_code = staff.directorate_code;
    if not found then raise exception 'School access denied' using errcode = '42501'; end if;
  end if;
  if p_custody_material is not null then
    select * into custody from public.directorate_materials where id = p_custody_material
      and directorate_code = staff.directorate_code and desk = 'custody' and register = 'furniture'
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
    insert into public.directorate_movements (id,material_id,direction,posted_on,reference,party,quantity,parent_id,created_by)
      values (gen_random_uuid(),p_custody_material,case when p_direction = 'issue' then 'receive' else 'issue' end,p_date,btrim(p_reference),'مستودع لوازم المديرية',move_quantity,p_id,auth.uid());
  end if;
end;
$$;

create or replace function public.find_custody_materials()
returns table (id uuid, name text, unit text, page_no integer) language sql stable security definer set search_path = '' as $$
  select m.id,m.name,m.unit,m.page_no from public.directorate_materials m
    join public.directorate_staff s on s.directorate_code = m.directorate_code
    where s.user_id = auth.uid() and s.duty in ('supplies','head') and m.desk = 'custody' and m.register = 'furniture'
    order by m.page_no;
$$;

create or replace function public.correct_directorate_movement(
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
