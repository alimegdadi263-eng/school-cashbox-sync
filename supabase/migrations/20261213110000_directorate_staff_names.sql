create table public.directorate_staff_names (
  directorate_code text not null,
  duty text not null check (duty in ('director', 'head', 'custody', 'supplies', 'records')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120),
  primary key (directorate_code, duty)
);

alter table public.directorate_staff_names enable row level security;
revoke all on public.directorate_staff_names from public, anon, authenticated;
grant select on public.directorate_staff_names to anon, authenticated;

create policy directorate_public_director_name on public.directorate_staff_names
  for select to anon, authenticated using (duty = 'director');

create policy directorate_read_staff_names on public.directorate_staff_names
  for select to authenticated using (exists (
    select 1 from public.directorate_staff s
    where s.user_id = (select auth.uid())
      and s.directorate_code = directorate_staff_names.directorate_code
  ));

create function public.set_directorate_staff_name(p_duty text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  code text := public.education_director_code();
  cleaned text := regexp_replace(btrim(p_name), '[[:space:]]+', ' ', 'g');
begin
  if code is null then
    raise exception 'Education director access required' using errcode = '42501';
  end if;
  if p_duty is null or p_duty not in ('director', 'head', 'custody', 'supplies', 'records')
    or cleaned is null or char_length(btrim(cleaned)) not between 1 and 120 then
    raise exception 'Invalid role or display name' using errcode = '22023';
  end if;

  cleaned := btrim(cleaned);
  insert into public.directorate_staff_names (directorate_code, duty, display_name)
    values (code, p_duty, cleaned)
    on conflict (directorate_code, duty) do update set display_name = excluded.display_name;
  return cleaned;
end;
$$;

revoke all on function public.set_directorate_staff_name(text, text) from public, anon, authenticated;
grant execute on function public.set_directorate_staff_name(text, text) to authenticated;
