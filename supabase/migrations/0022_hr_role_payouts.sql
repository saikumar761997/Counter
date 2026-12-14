-- HR role + how each person gets paid (check or cash) + paid marks per pay period.
-- HR sits between manager and owner: every store, people (hire, edit, deactivate), schedule,
-- hours, pay rates, payroll and lottery stock. Not owner-only things: adding stores, the
-- checklists, or making someone an owner.
-- Compares roles as text so it runs in one go right after the new enum value is added.

alter type public.app_role add value if not exists 'hr' before 'owner';

create or replace function private.role_rank(r public.app_role) returns int
language sql immutable set search_path = '' as $$
  select case r::text when 'cashier' then 1 when 'shift_lead' then 2 when 'manager' then 3
                      when 'hr' then 4 when 'owner' then 5 end
$$;

create or replace function private.is_office() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role::text in ('hr', 'owner') from public.profiles where id = auth.uid() and active), false)
$$;

create or replace function private.can_access_store(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.stores s
    join public.profiles me on me.id = auth.uid() and me.active and me.org_id = s.org_id
    where s.id = p_store
      and (
        me.role::text in ('owner', 'hr')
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
        me.role::text in ('owner', 'hr')
        or (me.role::text = 'manager' and exists (
              select 1 from public.store_access a
              where a.user_id = me.id and a.store_id = s.id and a.kind = 'manages'))
      )
  )
$$;

grant execute on all functions in schema private to authenticated;

-- HR can't touch the owner or make anyone an owner; managers still manage cashiers and leads only.
create or replace function private.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  caller text := private.auth_role()::text;
begin
  if new.org_id <> old.org_id then
    raise exception 'org_id cannot change';
  end if;
  if auth.uid() is not null and new.id = auth.uid()
     and (new.role <> old.role or new.active <> old.active) then
    raise exception 'You cannot change your own role or active status';
  end if;
  if caller = 'manager' and new.id <> auth.uid()
     and (old.role::text in ('manager', 'hr', 'owner') or new.role::text in ('manager', 'hr', 'owner')) then
    raise exception 'Only the owner or HR can change managers';
  end if;
  if caller = 'hr' and new.id <> auth.uid()
     and (old.role::text = 'owner' or new.role::text = 'owner') then
    raise exception 'Only the owner can change owners';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Hiring: HR adds anyone but an owner, and can assign managed stores.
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
  v_caller text := private.auth_role()::text;
  s uuid;
begin
  if v_org is null or v_caller is null then raise exception 'Not allowed'; end if;
  if v_caller not in ('manager', 'hr', 'owner') then raise exception 'Not allowed'; end if;
  if v_caller = 'manager' and p_role::text not in ('cashier', 'shift_lead') then
    raise exception 'Managers can add cashiers and shift leads only';
  end if;
  if v_caller = 'hr' and p_role::text = 'owner' then
    raise exception 'Only the owner can add an owner';
  end if;
  if not private.can_manage_store(p_home_store) then raise exception 'You do not manage that home store'; end if;
  foreach s in array coalesce(p_allowed, '{}') loop
    if not private.can_manage_store(s) then raise exception 'You do not manage one of the allowed stores'; end if;
  end loop;
  if coalesce(array_length(p_manages, 1), 0) > 0 and (v_caller not in ('owner', 'hr') or p_role::text <> 'manager') then
    raise exception 'Only the owner or HR can assign managed stores, to managers';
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

alter policy store_access_insert on public.store_access
  with check (
    org_id = private.auth_org()
    and exists (select 1 from public.profiles p where p.id = user_id and p.org_id = private.auth_org())
    and case when kind = 'manages' then private.is_office()
             else private.can_manage_store(store_id) end
  );
alter policy store_access_delete on public.store_access
  using (
    case when kind = 'manages' then private.is_office()
         else private.can_manage_store(store_id) end
  );

-- Pay rates and the pay period: owner and HR.
alter policy employee_pay_owner on public.employee_pay
  using (private.auth_active() and org_id = private.auth_org() and private.is_office())
  with check (org_id = private.auth_org() and private.is_office());
alter policy orgs_update on public.orgs
  using (private.auth_active() and id = private.auth_org() and private.is_office())
  with check (id = private.auth_org());

create or replace function public.fix_pack(p_pack uuid, p_game_name text, p_price_cents bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.packs;
begin
  select * into p from public.packs where id = p_pack;
  if p.id is null or not private.can_access_store(p.store_id)
     or private.auth_role()::text not in ('shift_lead', 'manager', 'hr', 'owner') then
    raise exception 'Only a shift lead, manager, HR or owner can fix a pack';
  end if;
  if coalesce(trim(p_game_name), '') = '' then raise exception 'Enter the game name'; end if;
  if p_price_cents is null or p_price_cents <= 0 or p_price_cents > 100000 then raise exception 'Pick the ticket price'; end if;
  update public.packs set game_name = trim(p_game_name), price_cents = p_price_cents where id = p_pack;
  update public.close_bin_counts c set price_cents = p_price_cents
    from public.closes cl
    where c.pack_id = p_pack and cl.id = c.close_id and cl.status = 'draft';
end $$;

-- How each person is paid. Null = not set yet.
alter table public.employee_pay add column if not exists pay_method text check (pay_method in ('check', 'cash'));
alter table public.employee_pay alter column hourly_rate_cents drop not null;

-- Paid marks: one row per person per pay period, written when HR hands over the check or cash.
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  period_start date not null,
  method text not null check (method in ('check', 'cash')),
  amount_cents bigint not null check (amount_cents >= 0),
  check_no text,
  paid_at timestamptz not null default now(),
  paid_by uuid references public.profiles (id),
  unique (user_id, period_start)
);
alter table public.payouts enable row level security;
create policy payouts_office on public.payouts for all to authenticated
  using (private.auth_active() and org_id = private.auth_org() and private.is_office())
  with check (org_id = private.auth_org() and private.is_office());
revoke all on public.payouts from anon;
