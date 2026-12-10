alter table public.education_director_audit
  add column hidden_at timestamptz,
  add column hidden_by uuid;

create policy education_audit_visible on public.education_director_audit
as restrictive for select to authenticated using (hidden_at is null);

create function public.hide_education_director_audit_entry(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare directorate text := public.education_director_code();
begin
  if directorate is null then raise exception 'Director access required' using errcode = '42501'; end if;
  update public.education_director_audit
    set hidden_at = clock_timestamp(), hidden_by = auth.uid()
    where id = p_id and directorate_code = directorate and hidden_at is null;
end;
$$;
revoke all on function public.hide_education_director_audit_entry(bigint) from public,anon;
grant execute on function public.hide_education_director_audit_entry(bigint) to authenticated;
