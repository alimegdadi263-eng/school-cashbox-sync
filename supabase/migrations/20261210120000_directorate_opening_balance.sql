create function public.post_directorate_opening_balance(
  p_id uuid, p_material uuid, p_date date, p_quantity numeric,
  p_serial_from bigint default null, p_serial_to bigint default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  staff public.directorate_staff%rowtype;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or staff.duty not in ('custody', 'supplies', 'head') then
    raise exception 'Opening balance access denied' using errcode = '42501';
  end if;
  perform 1 from public.directorate_materials where id = p_material
    and directorate_code = staff.directorate_code and (desk = staff.duty or staff.duty = 'head') for update;
  if not found then raise exception 'Material access denied' using errcode = '42501'; end if;
  if not exists (select 1 from public.directorate_movements where id = p_id and material_id = p_material)
    and exists (select 1 from public.directorate_movements where material_id = p_material) then
    raise exception 'Opening balance must be the first entry' using errcode = '55000';
  end if;
  perform public.post_directorate_movement(
    p_id, p_material, 'receive', p_date, 'رصيد افتتاحي', 'الرصيد المرحّل',
    p_quantity, p_serial_from, p_serial_to, null, null, null
  );
end;
$$;

revoke all on function public.post_directorate_opening_balance(uuid,uuid,date,numeric,bigint,bigint) from public,anon;
grant execute on function public.post_directorate_opening_balance(uuid,uuid,date,numeric,bigint,bigint) to authenticated;
