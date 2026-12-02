create table public.school_principal_directory (
  national_number text primary key references public.directorate_school_directory(national_number),
  principal_name text not null check (length(btrim(principal_name)) between 1 and 180)
);
alter table public.school_principal_directory enable row level security;
revoke all on public.school_principal_directory from public,anon,authenticated;

create function public.get_my_school_identity()
returns table (school_name text, principal_name text)
language sql stable security definer set search_path = '' as $$
  select d.name,p.principal_name
  from public.school_national_logins n
  join public.inventory_members m on m.user_id = n.user_id
  join public.inventory_schools s on s.code = m.school_code
  join public.directorate_school_directory d on d.national_number = n.national_number and d.directorate_code = s.directorate_code
  left join public.school_principal_directory p on p.national_number = n.national_number
  where n.user_id = (select auth.uid()) and public.has_role(n.user_id,'school');
$$;
revoke all on function public.get_my_school_identity() from public,anon,authenticated;
grant execute on function public.get_my_school_identity() to authenticated;
