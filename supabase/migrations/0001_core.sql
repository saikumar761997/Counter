-- Step 1: orgs, profiles, roles, RLS helpers.

create type public.app_role as enum ('cashier', 'shift_lead', 'manager', 'owner');

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'America/New_York',
  created_at timestamptz not null default now()
);

-- org_id on orgs is its own id; kept as a column so every table has org_id.
alter table public.orgs add column org_id uuid generated always as (id) stored;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  org_id uuid not null references public.orgs (id),
  full_name text not null,
  email text,
  phone text,          -- E.164, e.g. +16035551234
  role public.app_role not null default 'cashier',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_org_idx on public.profiles (org_id);
create unique index profiles_phone_uniq on public.profiles (phone) where phone is not null;

-- Helpers live in a schema the API does not expose.
create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.auth_org() returns uuid
language sql stable security definer set search_path = '' as $$
  select org_id from public.profiles where id = auth.uid() and active
$$;

create or replace function private.auth_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function private.auth_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false)
$$;

create or replace function private.role_rank(r public.app_role) returns int
language sql immutable set search_path = '' as $$
  select case r when 'cashier' then 1 when 'shift_lead' then 2 when 'manager' then 3 when 'owner' then 4 end
$$;

create or replace function private.has_role_at_least(r public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_rank(private.auth_role()) >= private.role_rank(r), false)
$$;

grant execute on all functions in schema private to authenticated;

-- RLS
alter table public.orgs enable row level security;
alter table public.profiles enable row level security;

create policy orgs_select on public.orgs for select to authenticated
  using (private.auth_active() and id = private.auth_org());
create policy orgs_update on public.orgs for update to authenticated
  using (private.auth_active() and id = private.auth_org() and private.has_role_at_least('owner'))
  with check (id = private.auth_org());

create policy profiles_select on public.profiles for select to authenticated
  using (private.auth_active() and org_id = private.auth_org());
-- Step 1: only owners edit profiles. Manager rules arrive with store access in Step 2.
create policy profiles_update on public.profiles for update to authenticated
  using (private.auth_active() and org_id = private.auth_org() and private.has_role_at_least('owner'))
  with check (org_id = private.auth_org());
-- No insert/delete policies: accounts are created server-side by invite.

-- Guard: nobody changes their own role/active, nobody moves orgs.
create or replace function private.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.org_id <> old.org_id then
    raise exception 'org_id cannot change';
  end if;
  if auth.uid() is not null and new.id = auth.uid()
     and (new.role <> old.role or new.active <> old.active) then
    raise exception 'You cannot change your own role or active status';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.profiles_guard();

-- Lock down defaults
revoke all on public.orgs, public.profiles from anon;
