create function public.list_directorate_material_statistics(p_desk text)
returns table (
  material_id uuid,
  register text,
  book_no integer,
  page_no integer,
  name text,
  unit text,
  balance numeric
)
language sql stable security invoker set search_path = '' as $$
  select m.id, m.register, m.book_no, m.page_no, m.name, m.unit,
    coalesce(sum(case when v.direction = 'receive' then v.quantity else -v.quantity end), 0)
  from public.directorate_materials m
  left join public.directorate_movements v on v.material_id = m.id
  where m.desk = p_desk
    and p_desk in ('custody', 'supplies')
  group by m.id, m.register, m.book_no, m.page_no, m.name, m.unit
  order by m.register, m.book_no, m.page_no, m.id;
$$;

revoke all on function public.list_directorate_material_statistics(text) from public, anon;
grant execute on function public.list_directorate_material_statistics(text) to authenticated;
