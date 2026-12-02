alter table public.directorate_school_directory add column national_number text
  check (national_number ~ '^[0-9]{6}$');
create unique index directorate_school_directory_national_number on public.directorate_school_directory(national_number);

update public.directorate_school_directory d set national_number = v.number
from (values
  (1, '111250'),
  (2, '114775'),
  (3, '111086'),
  (4, '111132'),
  (5, '114795'),
  (6, '114043'),
  (7, '111230'),
  (8, '111176'),
  (9, '111228'),
  (10, '111175'),
  (11, '111239'),
  (12, '111278'),
  (13, '114574'),
  (14, '114314'),
  (15, '111036'),
  (16, '111229'),
  (17, '111133'),
  (18, '111083'),
  (19, '111241'),
  (20, '111210'),
  (21, '111240'),
  (22, '114165'),
  (23, '111249'),
  (24, '114851'),
  (25, '111222'),
  (26, '111258'),
  (27, '114088'),
  (28, '111202'),
  (29, '111191'),
  (30, '111184'),
  (31, '111081'),
  (32, '111048'),
  (33, '113910'),
  (34, '111269'),
  (35, '111177'),
  (36, '111248'),
  (37, '111134'),
  (38, '114089'),
  (39, '111055'),
  (40, '111085'),
  (41, '113951'),
  (42, '111149'),
  (43, '111041'),
  (44, '111084'),
  (45, '111040'),
  (46, '114042'),
  (47, '113684'),
  (48, '111139'),
  (49, '111080'),
  (50, '111052'),
  (51, '114798'),
  (52, '111082'),
  (53, '111256'),
  (54, '111227'),
  (55, '113242'),
  (56, '111195'),
  (57, '111215'),
  (58, '111064'),
  (59, '114309'),
  (60, '111231')
) v(list_order,number)
where d.directorate_code = 'DIRECTORATE-01' and d.list_order = v.list_order;

create table public.school_national_logins (
  national_number text primary key check (national_number ~ '^[0-9]{6}$'),
  user_id uuid unique not null references public.inventory_members(user_id) on delete cascade
);
alter table public.school_national_logins enable row level security;
revoke all on public.school_national_logins from public,anon,authenticated;
grant select on public.school_national_logins to service_role;

create function public.link_school_national_login(p_number text,p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  roster public.directorate_school_directory%rowtype;
  linked_code text;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Admin required' using errcode = '42501'; end if;
  select * into roster from public.directorate_school_directory where national_number = p_number;
  if not found or p_user is null or not public.has_role(p_user,'school') then
    raise exception 'Valid school account and national number required' using errcode = '22023';
  end if;
  perform 1 from auth.users where id = p_user for update;
  select school_code into linked_code from public.inventory_members where user_id = p_user;
  if linked_code is not null and not exists (
    select 1 from public.inventory_schools where code = linked_code and directorate_code = roster.directorate_code
  ) then raise exception 'School belongs to a different directorate' using errcode = '42501'; end if;
  if linked_code is null then
    select code into linked_code from public.inventory_schools
      where directorate_code = roster.directorate_code and btrim(name) = btrim(roster.name)
      order by code limit 1;
    linked_code := coalesce(linked_code,'N-' || roster.national_number);
  end if;
  if exists (
    select 1 from public.inventory_schools s where s.directorate_code = roster.directorate_code
      and btrim(s.name) = btrim(roster.name) and s.code <> linked_code
  ) or exists (
    select 1 from public.inventory_members m join public.school_national_logins n on n.user_id = m.user_id
      where m.school_code = linked_code and n.national_number <> p_number
  ) then raise exception 'Conflicting school identity' using errcode = '23505'; end if;
  perform public.save_inventory_admin('school',linked_code,p_user,roster.name,roster.directorate_code);
  insert into public.school_national_logins(national_number,user_id) values(p_number,p_user)
    on conflict(national_number) do nothing;
  if not exists (select 1 from public.school_national_logins where national_number = p_number and user_id = p_user) then
    raise exception 'This number already belongs to another account' using errcode = '23505';
  end if;
end;
$$;
revoke all on function public.link_school_national_login(text,uuid) from public,anon,authenticated;
grant execute on function public.link_school_national_login(text,uuid) to authenticated;
