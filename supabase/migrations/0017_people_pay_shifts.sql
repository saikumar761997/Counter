-- People section: pay rates (owner only), pay period, contact phone, weekly shift plan.

-- 1. Contact phone: the number to call/text. Phone logins keep profiles.phone as the login.
alter table public.profiles add column if not exists contact_phone text;

-- 2. Pay period, set once by the owner. Overtime = over 40 hours in a Mon-Sun week, 1.5x.
alter table public.orgs
  add column if not exists pay_period text not null default 'weekly' check (pay_period in ('weekly', 'biweekly')),
  add column if not exists pay_period_anchor date not null default date '2026-12-07'; -- a Monday that starts a period

-- 3. Hourly rates. Only the owner sees or changes wages.
create table if not exists public.employee_pay (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  org_id uuid not null references public.orgs (id),
  hourly_rate_cents int not null check (hourly_rate_cents between 0 and 100000),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
alter table public.employee_pay enable row level security;
create policy employee_pay_owner on public.employee_pay for all to authenticated
  using (private.auth_active() and org_id = private.auth_org() and private.has_role_at_least('owner'))
  with check (org_id = private.auth_org() and private.has_role_at_least('owner'));
revoke all on public.employee_pay from anon;

-- 4. Weekly shift plan: who usually works where and when. One shift per person per day.
--    weekday 0 = Monday ... 6 = Sunday. ends_at < starts_at means it runs past midnight.
create table if not exists public.shift_plan (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  updated_at timestamptz not null default now(),
  unique (user_id, weekday)
);
create index if not exists shift_plan_store_idx on public.shift_plan (store_id, weekday);
alter table public.shift_plan enable row level security;
create policy shift_plan_select on public.shift_plan for select to authenticated
  using (private.auth_active() and org_id = private.auth_org()
         and (user_id = auth.uid() or private.can_access_store(store_id)));
create policy shift_plan_insert on public.shift_plan for insert to authenticated
  with check (org_id = private.auth_org() and private.can_manage_store(store_id));
create policy shift_plan_update on public.shift_plan for update to authenticated
  using (private.can_manage_store(store_id))
  with check (org_id = private.auth_org() and private.can_manage_store(store_id));
create policy shift_plan_delete on public.shift_plan for delete to authenticated
  using (private.can_manage_store(store_id));
revoke all on public.shift_plan from anon;
