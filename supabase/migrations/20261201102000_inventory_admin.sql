create unique index inventory_one_account_per_directorate
  on public.inventory_members(directorate_code) where directorate_code is not null;

create function public.list_inventory_admin()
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
    'accounts', coalesce((select jsonb_agg(jsonb_build_object(
      'id', u.id, 'email', u.email, 'name', p.school_name,
      'school', public.has_role(u.id, 'school')
    ) order by p.school_name, u.email)
      from auth.users u left join public.profiles p on p.id = u.id
      where u.email is not null and not public.has_role(u.id, 'admin')), '[]')
  );
end;
$$;

create function public.save_inventory_admin(
  action text, code text, account_id uuid default null,
  school_name text default null, directorate text default null
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if code is null or code !~ '^[A-Z0-9][A-Z0-9-]{0,39}$' then
    raise exception 'Invalid code' using errcode = '22023';
  end if;

  if action = 'school' then
    if directorate is null or directorate !~ '^[A-Z0-9][A-Z0-9-]{0,39}$'
      or nullif(btrim(school_name), '') is null or length(btrim(school_name)) > 150
      or account_id is null or not public.has_role(account_id, 'school') then
      raise exception 'Invalid school entry' using errcode = '22023';
    end if;
    insert into public.inventory_schools as s (code, name, directorate_code)
    values (code, btrim(school_name), directorate)
    on conflict on constraint inventory_schools_pkey do update set name = excluded.name
      where s.directorate_code = excluded.directorate_code;
    if not found then
      raise exception 'School belongs to another directorate' using errcode = '23505';
    end if;

    insert into public.inventory_members as m (user_id, school_code)
    values (account_id, code)
    on conflict (user_id) do nothing;
    if not exists (
      select 1 from public.inventory_members m
      where m.user_id = account_id and m.school_code = save_inventory_admin.code
    ) then
      raise exception 'Account is already assigned' using errcode = '23505';
    end if;
  elsif action = 'unlink_school' then
    delete from public.inventory_members m
    where m.school_code = save_inventory_admin.code and m.user_id = account_id;
  elsif action = 'directorate' then
    if account_id is null or exists (select 1 from public.user_roles r where r.user_id = account_id) then
      raise exception 'A dedicated account is required' using errcode = '22023';
    end if;
    delete from public.inventory_members m
    where m.directorate_code = save_inventory_admin.code and m.user_id <> account_id;

    insert into public.inventory_members as m (user_id, directorate_code)
    values (account_id, code)
    on conflict (user_id) do nothing;
    if not exists (
      select 1 from public.inventory_members m
      where m.user_id = account_id and m.directorate_code = save_inventory_admin.code
    ) then
      raise exception 'Account is already assigned' using errcode = '23505';
    end if;
  elsif action = 'disable_directorate' then
    delete from public.inventory_members m where m.directorate_code = save_inventory_admin.code;
  else
    raise exception 'Invalid action' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.list_inventory_admin() from public, anon, authenticated;
revoke all on function public.save_inventory_admin(text,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.list_inventory_admin() to authenticated;
grant execute on function public.save_inventory_admin(text,text,uuid,text,text) to authenticated;
