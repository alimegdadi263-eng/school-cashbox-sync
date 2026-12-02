create function public.change_directorate_material_page(
  p_id uuid, p_expected_page integer, p_expected_name text, p_expected_unit text, p_delete boolean,
  p_page integer default null, p_name text default null, p_unit text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  staff public.directorate_staff%rowtype;
  material public.directorate_materials%rowtype;
begin
  if p_delete is null then raise exception 'Invalid page action' using errcode = '22023'; end if;
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or staff.duty not in ('head','custody','supplies') then
    raise exception 'Register access denied' using errcode = '42501';
  end if;
  select * into material from public.directorate_materials where id = p_id and directorate_code = staff.directorate_code
    and (desk = staff.duty or staff.duty = 'head') for update;
  if not found then raise exception 'Page unavailable' using errcode = '42501'; end if;
  if (material.page_no,material.name,material.unit) is distinct from (p_expected_page,p_expected_name,p_expected_unit) then
    raise exception 'Page was changed' using errcode = '40001';
  end if;
  if p_delete then
    if exists (select 1 from public.directorate_movements where material_id = p_id) then
      raise exception 'Page has registered movements' using errcode = '23514';
    end if;
    delete from public.directorate_materials where id = p_id;
  else
    if (material.name,material.unit) is distinct from (btrim(p_name),btrim(p_unit))
      and exists (select 1 from public.directorate_movements m
        where m.material_id = p_id and (m.parent_id is not null or exists
          (select 1 from public.directorate_movements c where c.parent_id = m.id))) then
      raise exception 'Page is tied to an inter-register transfer' using errcode = '23514';
    end if;
    update public.directorate_materials set page_no = p_page, name = btrim(p_name), unit = btrim(p_unit) where id = p_id;
  end if;
end;
$$;
revoke all on function public.change_directorate_material_page(uuid,integer,text,text,boolean,integer,text,text)
  from public, anon, authenticated;
grant execute on function public.change_directorate_material_page(uuid,integer,text,text,boolean,integer,text,text)
  to authenticated;
