create function public.normalize_custody_material_text(value text)
returns text language sql immutable strict set search_path='' as $$
  select regexp_replace(
    regexp_replace(
      btrim(regexp_replace(regexp_replace(lower(value), '[ـًٌٍَُِّْٰ]', '', 'g'), '[[:space:]]+', ' ', 'g')),
      'هة( |$)', 'ه\1', 'g'
    ),
    'ه( |$)', 'ة\1', 'g'
  );
$$;

revoke all on function public.normalize_custody_material_text(text) from public,anon,authenticated;

create function public.list_custody_transfer_matching_pages(p_id uuid,p_register text,p_book integer)
returns table(id uuid,page_no integer,unit text)
language sql stable security definer set search_path='' as $$
  select m.id,m.page_no,m.unit
  from public.list_pending_custody_transfers() t
  join public.directorate_staff s on s.user_id=auth.uid() and s.duty in ('custody','head')
  join public.directorate_materials m on m.directorate_code=s.directorate_code
  where t.id=p_id and m.desk='custody' and m.register=p_register and m.book_no=p_book
    and (m.register='licenses')=(t.source_register='licenses')
    and public.normalize_custody_material_text(m.name)=public.normalize_custody_material_text(t.material_name)
    and public.normalize_custody_material_text(m.unit)=public.normalize_custody_material_text(t.unit)
  order by m.page_no,m.id;
$$;

revoke all on function public.list_custody_transfer_matching_pages(uuid,text,integer) from public,anon;
grant execute on function public.list_custody_transfer_matching_pages(uuid,text,integer) to authenticated;

-- Apply the same matching rule when accepting a transfer and when reposting a linked correction.
do $migration$
declare
  definition text;
  patched text;
begin
  definition := pg_get_functiondef('public.receive_custody_transfer(uuid,timestamptz,uuid,text)'::regprocedure);
  patched := replace(definition,'name=source.name and unit=source.unit',
    'public.normalize_custody_material_text(name)=public.normalize_custody_material_text(source.name) and public.normalize_custody_material_text(unit)=public.normalize_custody_material_text(source.unit)');
  if patched=definition then raise exception 'Unexpected transfer receipt definition'; end if;
  execute patched;

  definition := pg_get_functiondef('public.post_directorate_movement(uuid,uuid,text,date,text,text,numeric,bigint,bigint,text,text,uuid)'::regprocedure);
  patched := replace(definition,'name = material.name and unit = material.unit',
    'public.normalize_custody_material_text(name)=public.normalize_custody_material_text(material.name) and public.normalize_custody_material_text(unit)=public.normalize_custody_material_text(material.unit)');
  if patched=definition then raise exception 'Unexpected movement posting definition'; end if;
  execute patched;
end;
$migration$;
