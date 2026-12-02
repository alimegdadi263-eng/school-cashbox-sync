create table public.directorate_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  directorate_code text not null check (directorate_code ~ '^[A-Z0-9][A-Z0-9-]{0,39}$'),
  duty text not null check (duty in ('head','custody','supplies','records')),
  unique (directorate_code, duty)
);

create table public.directorate_materials (
  id uuid primary key default gen_random_uuid(),
  directorate_code text not null,
  desk text not null check (desk in ('custody','supplies')),
  register text not null check (register in ('furniture','seals','consumables','nutrition','licenses')),
  page_no integer not null check (page_no > 0),
  name text not null check (length(btrim(name)) between 1 and 250),
  unit text not null check (length(btrim(unit)) between 1 and 60),
  unique (directorate_code,desk,register,page_no)
);

create table public.directorate_movements (
  id uuid primary key,
  material_id uuid not null references public.directorate_materials(id),
  direction text not null check (direction in ('receive','issue','dispose')),
  posted_on date not null,
  reference text not null check (length(btrim(reference)) between 1 and 150),
  party text not null check (length(btrim(party)) between 1 and 250),
  quantity numeric(18,3) not null check (quantity between 0.001 and 1000000000),
  serial_from bigint,
  serial_to bigint,
  signed_by text,
  school_code text references public.inventory_schools(code),
  parent_id uuid unique references public.directorate_movements(id),
  created_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp()
);
create index directorate_movements_material_idx on public.directorate_movements(material_id, recorded_at);
create index directorate_movements_school_idx on public.directorate_movements(school_code) where school_code is not null;

alter table public.directorate_staff enable row level security;
alter table public.directorate_materials enable row level security;
alter table public.directorate_movements enable row level security;
revoke all on public.directorate_staff, public.directorate_materials, public.directorate_movements from public, anon, authenticated;
grant select on public.directorate_staff, public.directorate_materials, public.directorate_movements to authenticated;

create policy directorate_staff_self on public.directorate_staff for select to authenticated
  using (user_id = (select auth.uid()));
create policy directorate_material_visible on public.directorate_materials for select to authenticated
  using (exists (select 1 from public.directorate_staff s where s.directorate_code = directorate_materials.directorate_code
    and (s.duty = desk or s.duty in ('head','records'))));
create policy directorate_movements_visible on public.directorate_movements for select to authenticated
  using (exists (select 1 from public.directorate_materials m where m.id = material_id));
create policy staff_inventory_schools on public.inventory_schools for select to authenticated
  using (exists (select 1 from public.directorate_staff s where s.directorate_code = inventory_schools.directorate_code
    and s.duty in ('head','records','supplies')));
drop policy inventory_visible_reports on public.inventory_reports;
create policy inventory_visible_reports on public.inventory_reports for select to authenticated
  using (exists (select 1 from public.inventory_members m join public.inventory_schools sc
    on sc.code = inventory_reports.school_code
    where m.user_id = (select auth.uid()) and (m.school_code = sc.code or m.directorate_code = sc.directorate_code)));
create policy staff_inventory_reports on public.inventory_reports for select to authenticated
  using (exists (select 1 from public.inventory_schools sc join public.directorate_staff s
    on s.directorate_code = sc.directorate_code where sc.code = school_code and s.duty in ('head','records')));
create policy protect_staff_from_finance_backups on public.user_backups as restrictive for all to authenticated
  using (not exists (select 1 from public.directorate_staff))
  with check (not exists (select 1 from public.directorate_staff));

create function public.manage_directorate_staff(p_code text, p_duty text, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9][A-Z0-9-]{0,39}$'
    or p_duty is null or p_duty not in ('head','custody','supplies','records') then
    raise exception 'Invalid directorate role' using errcode = '22023';
  end if;
  if p_user is not null then perform 1 from auth.users where id = p_user for update; end if;
  if p_user is not null and (exists (select 1 from public.user_roles where user_id = p_user)
    or exists (select 1 from public.inventory_members where user_id = p_user)) then
    raise exception 'Dedicated staff account required' using errcode = '22023';
  end if;
  delete from public.directorate_staff where directorate_code = p_code and duty = p_duty;
  if p_user is not null then
    insert into public.directorate_staff (user_id,directorate_code,duty) values (p_user,p_code,p_duty);
    update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{"inventory_directorate":true}'::jsonb
      where id = p_user;
  end if;
end;
$$;

create function public.list_directorate_staff(p_code text)
returns table (user_id uuid, duty text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin required' using errcode = '42501';
  end if;
  return query select s.user_id,s.duty from public.directorate_staff s where s.directorate_code = p_code;
end;
$$;

create function public.add_directorate_material(p_register text,p_page integer,p_name text,p_unit text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare staff public.directorate_staff%rowtype; new_id uuid;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or staff.duty not in ('custody','supplies') then
    raise exception 'Register access denied' using errcode = '42501';
  end if;
  insert into public.directorate_materials (directorate_code,desk,register,page_no,name,unit)
    values (staff.directorate_code,staff.duty,p_register,p_page,btrim(p_name),btrim(p_unit))
    returning id into new_id;
  return new_id;
end;
$$;

create function public.post_directorate_movement(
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
  if not found or staff.duty not in ('custody','supplies') then
    raise exception 'Movement access denied' using errcode = '42501';
  end if;
  select * into material from public.directorate_materials where id = p_material
    and directorate_code = staff.directorate_code and desk = staff.duty for update;
  if not found then raise exception 'Material access denied' using errcode = '42501'; end if;
  if p_direction is null or p_direction not in ('receive','issue','dispose')
    or p_date is null
    or (p_direction = 'dispose' and (staff.duty <> 'custody' or material.register = 'licenses'))
    or (p_school is not null and (staff.duty <> 'supplies' or p_custody_material is not null))
    or (p_custody_material is not null and (staff.duty <> 'supplies' or material.register <> 'furniture')) then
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

create function public.find_custody_materials()
returns table (id uuid, name text, unit text, page_no integer) language sql stable security definer set search_path = '' as $$
  select m.id,m.name,m.unit,m.page_no from public.directorate_materials m
    join public.directorate_staff s on s.directorate_code = m.directorate_code
    where s.user_id = auth.uid() and s.duty = 'supplies' and m.desk = 'custody' and m.register = 'furniture'
    order by m.page_no;
$$;

revoke all on function public.manage_directorate_staff(text,text,uuid), public.list_directorate_staff(text),
  public.add_directorate_material(text,integer,text,text), public.find_custody_materials(),
  public.post_directorate_movement(uuid,uuid,text,date,text,text,numeric,bigint,bigint,text,text,uuid) from public, anon, authenticated;
grant execute on function public.manage_directorate_staff(text,text,uuid), public.list_directorate_staff(text),
  public.add_directorate_material(text,integer,text,text), public.find_custody_materials(),
  public.post_directorate_movement(uuid,uuid,text,date,text,text,numeric,bigint,bigint,text,text,uuid) to authenticated;

create function public.guard_staff_account_reuse()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from auth.users where id = new.user_id for update;
  if exists (select 1 from public.directorate_staff where user_id = new.user_id) then
    raise exception 'Directorate staff account cannot be assigned another role' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_staff_account_reuse() from public, anon, authenticated;
create trigger staff_account_not_inventory_member before insert or update on public.inventory_members
  for each row execute function public.guard_staff_account_reuse();
create trigger staff_account_not_school_role before insert or update on public.user_roles
  for each row execute function public.guard_staff_account_reuse();

create index directorate_reports_latest_inventory on public.inventory_reports(school_code, created_at desc, id desc)
  where kind = 'inventory';

create function public.list_school_deliveries(p_school text, p_before timestamptz default null)
returns table (
  id uuid, name text, unit text, register text, posted_on date, reference text, quantity numeric, direction text, recorded_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select v.id,m.name,m.unit,m.register,v.posted_on,v.reference,v.quantity,v.direction,v.recorded_at
  from public.directorate_movements v join public.directorate_materials m on m.id = v.material_id
  join public.inventory_schools sc on sc.code = v.school_code and sc.directorate_code = m.directorate_code
  where sc.code = p_school and (p_before is null or v.recorded_at < p_before)
    and (exists (select 1 from public.inventory_members b where b.user_id = auth.uid() and b.school_code = sc.code)
     or exists (select 1 from public.directorate_staff s where s.user_id = auth.uid()
       and s.directorate_code = sc.directorate_code and s.duty in ('head','records','supplies')))
  order by v.recorded_at desc, v.id desc limit 50;
$$;
revoke all on function public.list_school_deliveries(text,timestamptz) from public, anon, authenticated;
grant execute on function public.list_school_deliveries(text,timestamptz) to authenticated;

create function public.compare_school_supplies(p_school text)
returns table (name text, unit text, issued numeric, item_names_found bigint, reported numeric)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select sc.code,sc.directorate_code from public.inventory_schools sc
    join public.directorate_staff s on s.directorate_code = sc.directorate_code
    where sc.code = p_school and s.user_id = auth.uid() and s.duty in ('head','records')
  ), last_report as (
    select r.items,r.created_at from public.inventory_reports r join allowed a on a.code = r.school_code
    where r.kind = 'inventory' order by r.created_at desc, r.id desc limit 1
  ), dispatched as (
    select m.name,m.unit,sum(case when v.direction = 'issue' then v.quantity else -v.quantity end) as issued from public.directorate_movements v
    join public.directorate_materials m on m.id = v.material_id
    join allowed a on a.code = v.school_code and a.directorate_code = m.directorate_code
    join last_report r on v.posted_on <= (r.created_at at time zone 'Asia/Amman')::date and v.recorded_at <= r.created_at
    where m.register <> 'licenses'
    group by m.name,m.unit
  )
  select d.name,d.unit,d.issued,count(i.name),sum(i.existing) from dispatched d
  cross join last_report r left join lateral jsonb_to_recordset(r.items) as i(name text, existing numeric)
    on lower(btrim(i.name)) = lower(btrim(d.name))
  group by d.name,d.unit,d.issued order by d.name,d.unit;
$$;
revoke all on function public.compare_school_supplies(text) from public, anon, authenticated;
grant execute on function public.compare_school_supplies(text) to authenticated;

alter table public.inventory_reports drop constraint inventory_reports_kind_check;
alter table public.inventory_reports add constraint inventory_reports_kind_check
  check (kind in ('inventory', 'feedback', 'request', 'reply', 'school_message', 'directorate_message','school_register'));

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
  if not found then
    select s.directorate_code into membership.directorate_code
    from public.directorate_staff s where s.user_id = auth.uid() and s.duty = 'head';
  end if;
  if not found or not exists (
    select 1 from public.inventory_schools s where s.code = target_school
      and (s.code = membership.school_code or s.directorate_code = membership.directorate_code)
  ) then
    raise exception 'Inventory access denied' using errcode = '42501';
  end if;

  if report_kind is null or
    (membership.school_code is not null and report_kind not in ('inventory', 'reply', 'school_message','school_register')) or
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
        when 'feedback' then r.kind in ('inventory', 'reply','school_register')
        when 'inventory' then r.kind in ('request', 'feedback')
        else false
      end
    )) then
    raise exception 'Invalid related report' using errcode = '22023';
  end if;

  if report_kind in ('inventory','school_register') then
    if report_kind = 'school_register' and length(btrim(coalesce(report_note,''))) not between 1 and 4000 then
      raise exception 'Saved register label is required' using errcode = '22023';
    end if;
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
