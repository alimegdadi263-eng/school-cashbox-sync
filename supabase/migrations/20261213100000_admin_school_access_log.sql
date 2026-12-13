create table if not exists public.admin_school_access_log (
  id bigint generated always as identity primary key,
  administrator_id uuid not null,
  school_user_id uuid not null,
  requested_at timestamptz not null default now()
);

alter table public.admin_school_access_log enable row level security;
revoke all on public.admin_school_access_log from anon, authenticated;
grant insert on public.admin_school_access_log to service_role;
