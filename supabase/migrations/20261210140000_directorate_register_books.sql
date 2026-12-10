create table public.directorate_register_books (
  directorate_code text not null,
  desk text not null check (desk in ('custody','supplies')),
  register text not null check (register in ('furniture','seals','consumables','nutrition','licenses')),
  book_no integer not null check (book_no > 1),
  primary key (directorate_code,desk,register,book_no)
);
alter table public.directorate_register_books enable row level security;

alter table public.directorate_materials add column book_no integer not null default 1 check (book_no > 0);
do $$
declare previous_constraint text;
begin
  select conname into strict previous_constraint from pg_constraint
  where conrelid = 'public.directorate_materials'::regclass
    and pg_get_constraintdef(oid) = 'UNIQUE (directorate_code, desk, register, page_no)';
  execute format('alter table public.directorate_materials drop constraint %I', previous_constraint);
end;
$$;
alter table public.directorate_materials add unique (directorate_code,desk,register,book_no,page_no);

create function public.list_directorate_register_books(p_desk text,p_register text)
returns setof integer language sql stable security definer set search_path = '' as $$
  select b.book_no from public.directorate_register_books b
  join public.directorate_staff s on s.directorate_code = b.directorate_code
  where s.user_id = auth.uid() and s.duty in (p_desk,'head')
    and b.desk = p_desk and b.register = p_register
  order by b.book_no;
$$;

create function public.add_directorate_register_book(p_desk text,p_register text,p_book integer)
returns void language plpgsql security definer set search_path = '' as $$
declare staff public.directorate_staff%rowtype;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or p_desk is null or p_desk not in ('custody','supplies') or staff.duty not in (p_desk,'head') then
    raise exception 'Register access denied' using errcode = '42501';
  end if;
  insert into public.directorate_register_books (directorate_code,desk,register,book_no)
    values (staff.directorate_code,p_desk,p_register,p_book)
    on conflict do nothing;
end;
$$;

create function public.add_directorate_material(p_register text,p_page integer,p_name text,p_unit text,p_desk text,p_book integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare staff public.directorate_staff%rowtype; new_id uuid;
begin
  select * into staff from public.directorate_staff where user_id = auth.uid() for share;
  if not found or p_desk is null or p_desk not in ('custody','supplies') or staff.duty not in (p_desk,'head') then
    raise exception 'Register access denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.directorate_register_books b where
    (b.directorate_code,b.desk,b.register,b.book_no) = (staff.directorate_code,p_desk,p_register,p_book)) then
    raise exception 'Register book unavailable' using errcode = '22023';
  end if;
  insert into public.directorate_materials (directorate_code,desk,register,book_no,page_no,name,unit)
    values (staff.directorate_code,p_desk,p_register,p_book,p_page,btrim(p_name),btrim(p_unit))
    returning id into new_id;
  return new_id;
end;
$$;

create function public.list_directorate_custody_transfer_pages()
returns table (id uuid, name text, unit text, page_no integer, book_no integer)
language sql stable security definer set search_path = '' as $$
  select m.id,m.name,m.unit,m.page_no,m.book_no
  from public.find_custody_materials() p join public.directorate_materials m on m.id=p.id
  order by m.book_no,m.page_no;
$$;

revoke all on function public.list_directorate_register_books(text,text), public.add_directorate_register_book(text,text,integer),
  public.add_directorate_material(text,integer,text,text,text,integer), public.list_directorate_custody_transfer_pages() from public,anon;
grant execute on function public.list_directorate_register_books(text,text), public.add_directorate_register_book(text,text,integer),
  public.add_directorate_material(text,integer,text,text,text,integer), public.list_directorate_custody_transfer_pages() to authenticated;
