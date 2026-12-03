create or replace function public.list_inventory_admin()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'schools', coalesce((select jsonb_agg(to_jsonb(s) order by s.name, s.code)
      from public.inventory_schools s), '[]'),
    'members', coalesce((select jsonb_agg(to_jsonb(m)) from public.inventory_members m), '[]'),
    'national_logins', coalesce((select jsonb_agg(jsonb_build_object('user_id',n.user_id,'national_number',n.national_number))
      from public.school_national_logins n), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id',s.user_id,
      'duty',case when s.is_education_director then 'director' else s.duty end))
      from public.directorate_staff s), '[]'),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object(
      'id', u.id, 'email', u.email, 'name', p.school_name,
      'school', public.has_role(u.id, 'school')
    ) order by p.school_name, u.email)
      from auth.users u left join public.profiles p on p.id = u.id
      where u.email is not null and not public.has_role(u.id, 'admin')), '[]')
  );
end;
$$;
