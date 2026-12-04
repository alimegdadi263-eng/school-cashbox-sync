create function public.search_directorate_documents(p_reference text,p_offset integer default 0)
returns table (
  id uuid, material_id uuid, desk text, register text, page_no integer, material_name text, unit text,
  direction text, reference text, party text, posted_on date, quantity numeric,
  related_reference text, related_pending boolean
)
language sql stable security invoker set search_path='' as $$
  select v.id,m.id,m.desk,m.register,m.page_no,m.name,m.unit,
    v.direction,v.reference,v.party,v.posted_on,v.quantity,
    related.reference,coalesce(related.custody_document_pending,false)
  from public.directorate_movements v
  join public.directorate_materials m on m.id=v.material_id
  left join lateral (
    select r.reference,r.custody_document_pending from public.directorate_movements r
    where r.id=v.parent_id or r.parent_id=v.id
    limit 1
  ) related on true
  where length(btrim(coalesce(p_reference,''))) between 1 and 150 and not v.custody_document_pending
    and strpos(lower(v.reference),lower(btrim(p_reference)))>0
  order by (lower(v.reference)=lower(btrim(p_reference))) desc,v.posted_on desc,v.recorded_at desc,v.id
  limit 26 offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.search_directorate_documents(text,integer) from public,anon,authenticated;
grant execute on function public.search_directorate_documents(text,integer) to authenticated;
