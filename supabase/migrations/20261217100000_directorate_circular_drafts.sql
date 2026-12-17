create table public.directorate_circular_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  audience text not null check (audience in ('ministry', 'schools')),
  number text not null check (char_length(number) between 1 and 60),
  circular_date date not null,
  corresponding text not null check (char_length(corresponding) <= 60),
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null check (char_length(body) between 1 and 6000),
  copies text not null check (char_length(copies) <= 1000),
  updated_at timestamptz not null default now()
);

create index directorate_circular_drafts_owner_idx on public.directorate_circular_drafts(user_id, updated_at desc);
alter table public.directorate_circular_drafts enable row level security;
revoke all on public.directorate_circular_drafts from public, anon, authenticated;
grant select, insert on public.directorate_circular_drafts to authenticated;
grant update (audience, number, circular_date, corresponding, subject, body, copies, updated_at)
  on public.directorate_circular_drafts to authenticated;

create policy directorate_circular_drafts_owner on public.directorate_circular_drafts
  for all to authenticated using (
    user_id = (select auth.uid()) and (
      exists (select 1 from public.directorate_staff s where s.user_id = (select auth.uid()) and s.duty = 'head')
      or exists (select 1 from public.directorate_forms_staff s where s.user_id = (select auth.uid()))
    )
  );
