create function public.receive_custody_transfer_on_new_page(
  p_id uuid,p_expected timestamptz,p_register text,p_book integer,p_page integer,p_reference text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  staff public.directorate_staff%rowtype;
  source public.directorate_materials%rowtype;
  received_page public.directorate_materials%rowtype;
  destination uuid;
begin
  select * into staff from public.directorate_staff where user_id=auth.uid() and duty in ('custody','head') for share;
  if not found then raise exception 'Custody access denied' using errcode='42501'; end if;
  select m.* into source from public.directorate_materials m
    join public.directorate_movements v on v.material_id=m.id
    where v.id=p_id and m.directorate_code=staff.directorate_code and m.desk='supplies' for update of m;
  if not found then raise exception 'Transfer unavailable' using errcode='42501'; end if;
  select m.* into received_page from public.directorate_movements v
    join public.directorate_materials m on m.id=v.material_id where v.parent_id=p_id;
  if found then
    if (received_page.register,received_page.book_no,received_page.page_no) is distinct from (p_register,p_book,p_page) then
      raise exception 'Transfer already received' using errcode='40001';
    end if;
    destination := received_page.id;
  elsif p_book=1 then
    destination := public.add_directorate_material(p_register,p_page,source.name,source.unit,'custody');
  else
    destination := public.add_directorate_material(p_register,p_page,source.name,source.unit,'custody',p_book);
  end if;
  perform public.receive_custody_transfer(p_id,p_expected,destination,p_reference);
  return destination;
end;
$$;

revoke all on function public.receive_custody_transfer_on_new_page(uuid,timestamptz,text,integer,integer,text) from public,anon;
grant execute on function public.receive_custody_transfer_on_new_page(uuid,timestamptz,text,integer,integer,text) to authenticated;
