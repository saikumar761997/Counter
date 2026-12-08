-- Step 2: stores, store access (home, allowed, manages), one-shift cover grants.

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  number text,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  geofence_m int not null default 200 check (geofence_m between 50 and 2000),
  tolerance_cents bigint not null default 1000 check (tolerance_cents >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index stores_org_idx on public.stores (org_id);

alter table public.profiles add column home_store_id uuid references public.stores (id);

create type public.store_access_kind as enum ('allowed', 'manages');

create table public.store_access (
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  kind public.store_access_kind not null,
  created_at timestamptz not null default now(),
  primary key (user_id, store_id, kind)
);
create index store_access_store_idx on public.store_access (store_id);

create table public.cover_grants (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  granted_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '16 hours',
  ended_at timestamptz,
  check (expires_at > created_at)
);
create index cover_grants_user_idx on public.cover_grants (user_id, store_id);

-- Access helpers ------------------------------------------------------------

create or replace function private.can_access_store(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.stores s
    join public.profiles me on me.id = auth.uid() and me.active and me.org_id = s.org_id
    where s.id = p_store
      and (
        me.role = 'owner'
        or me.home_store_id = s.id
        or exists (select 1 from public.store_access a where a.user_id = me.id and a.store_id = s.id)
        or exists (select 1 from public.cover_grants c
                   where c.user_id = me.id and c.store_id = s.id
                     and c.ended_at is null and now() < c.expires_at)
      )
  )
$$;

create or replace function private.can_manage_store(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.stores s
    join public.profiles me on me.id = auth.uid() and me.active and me.org_id = s.org_id
    where s.id = p_store
      and (
        me.role = 'owner'
        or (me.role = 'manager' and exists (
              select 1 from public.store_access a
              where a.user_id = me.id and a.store_id = s.id and a.kind = 'manages'))
      )
  )
$$;

grant execute on all functions in schema private to authenticated;

-- RLS -----------------------------------------------------------------------

alter table public.stores enable row level security;
alter table public.store_access enable row level security;
alter table public.cover_grants enable row level security;

create policy stores_select on public.stores for select to authenticated
  using (private.can_access_store(id));
create policy stores_insert on public.stores for insert to authenticated
  with check (private.has_role_at_least('owner') and org_id = private.auth_org());
create policy stores_update on public.stores for update to authenticated
  using (private.can_manage_store(id))
  with check (org_id = private.auth_org());

create policy store_access_select on public.store_access for select to authenticated
  using (private.auth_active() and (user_id = auth.uid() or private.can_manage_store(store_id)));
create policy store_access_insert on public.store_access for insert to authenticated
  with check (
    org_id = private.auth_org()
    and exists (select 1 from public.profiles p where p.id = user_id and p.org_id = private.auth_org())
    and case when kind = 'manages' then private.has_role_at_least('owner')
             else private.can_manage_store(store_id) end
  );
create policy store_access_delete on public.store_access for delete to authenticated
  using (
    case when kind = 'manages' then private.has_role_at_least('owner')
         else private.can_manage_store(store_id) end
  );

create policy cover_select on public.cover_grants for select to authenticated
  using (private.auth_active() and (user_id = auth.uid() or private.can_manage_store(store_id)));
create policy cover_insert on public.cover_grants for insert to authenticated
  with check (
    org_id = private.auth_org() and granted_by = auth.uid()
    and private.can_manage_store(store_id)
    and exists (select 1 from public.profiles p where p.id = user_id and p.org_id = private.auth_org() and p.active)
    and expires_at <= now() + interval '24 hours'
  );
create policy cover_update on public.cover_grants for update to authenticated
  using (private.can_manage_store(store_id))
  with check (private.can_manage_store(store_id));

-- Profiles: managers can now edit employees whose home store they manage.
drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (
    private.auth_active() and org_id = private.auth_org()
    and (private.has_role_at_least('owner') or private.can_manage_store(home_store_id))
  )
  with check (
    org_id = private.auth_org()
    and (private.has_role_at_least('owner') or private.can_manage_store(home_store_id))
  );

create or replace function private.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  caller public.app_role := private.auth_role();
begin
  if new.org_id <> old.org_id then
    raise exception 'org_id cannot change';
  end if;
  if auth.uid() is not null and new.id = auth.uid()
     and (new.role <> old.role or new.active <> old.active) then
    raise exception 'You cannot change your own role or active status';
  end if;
  -- Managers manage cashiers and shift leads only.
  if caller = 'manager' and new.id <> auth.uid()
     and (old.role in ('manager', 'owner') or new.role in ('manager', 'owner')) then
    raise exception 'Only the owner can change managers and owners';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Invite: the server creates the auth user with the secret key, then calls this
-- as the signed-in manager/owner, so the database itself checks permissions.
create or replace function public.attach_employee(
  p_user_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_role public.app_role,
  p_home_store uuid,
  p_allowed uuid[] default '{}',
  p_manages uuid[] default '{}'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.auth_org();
  v_caller public.app_role := private.auth_role();
  s uuid;
begin
  if v_org is null or v_caller is null then raise exception 'Not allowed'; end if;
  if v_caller not in ('manager', 'owner') then raise exception 'Not allowed'; end if;
  if v_caller = 'manager' and p_role not in ('cashier', 'shift_lead') then
    raise exception 'Managers can add cashiers and shift leads only';
  end if;
  if not private.can_manage_store(p_home_store) then raise exception 'You do not manage that home store'; end if;
  foreach s in array coalesce(p_allowed, '{}') loop
    if not private.can_manage_store(s) then raise exception 'You do not manage one of the allowed stores'; end if;
  end loop;
  if coalesce(array_length(p_manages, 1), 0) > 0 and (v_caller <> 'owner' or p_role <> 'manager') then
    raise exception 'Only the owner can assign managed stores, to managers';
  end if;
  if exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'That account already exists';
  end if;

  insert into public.profiles (id, org_id, full_name, email, phone, role, home_store_id)
  values (p_user_id, v_org, p_full_name, nullif(p_email, ''), nullif(p_phone, ''), p_role, p_home_store);

  insert into public.store_access (org_id, user_id, store_id, kind)
  select v_org, p_user_id, x, 'allowed' from unnest(coalesce(p_allowed, '{}')) x
  where x <> p_home_store
  on conflict do nothing;

  insert into public.store_access (org_id, user_id, store_id, kind)
  select v_org, p_user_id, x, 'manages' from unnest(coalesce(p_manages, '{}')) x
  on conflict do nothing;
end $$;

revoke all on function public.attach_employee from public, anon;
grant execute on function public.attach_employee to authenticated;

revoke all on public.stores, public.store_access, public.cover_grants from anon;
