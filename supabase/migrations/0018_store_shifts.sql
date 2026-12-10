-- Schedule by location: each store picks its own shifts (Opening, Closing, Overnight...),
-- people are assigned per weekday, one-day changes override the pattern, and leave opens gaps.
-- Replaces shift_plan (per-person times), which the app no longer reads.

create table public.store_shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(name) between 1 and 30),
  starts_at time not null,
  ends_at time not null,              -- earlier than starts_at = runs past midnight
  needed smallint not null default 1 check (needed between 1 and 5),
  sort smallint not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index store_shifts_store_idx on public.store_shifts (store_id);

-- The usual week: this person works this shift every <weekday> (0 = Monday).
create table public.shift_assignments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  shift_id uuid not null references public.store_shifts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  created_at timestamptz not null default now(),
  unique (shift_id, user_id, weekday)
);
create index shift_assignments_user_idx on public.shift_assignments (user_id);

-- One date only: 'add' puts someone on, 'remove' takes a usual person off that day.
create table public.shift_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  shift_id uuid not null references public.store_shifts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('add', 'remove')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (shift_id, user_id, day)
);
create index shift_changes_day_idx on public.shift_changes (day);

create table public.staff_leave (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index staff_leave_user_idx on public.staff_leave (user_id, last_day);

create or replace function private.shift_store(p_shift uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select store_id from public.store_shifts where id = p_shift
$$;
grant execute on function private.shift_store(uuid) to authenticated;

alter table public.store_shifts enable row level security;
alter table public.shift_assignments enable row level security;
alter table public.shift_changes enable row level security;
alter table public.staff_leave enable row level security;

-- Anyone at a store sees its shifts and who works them; managers of the store change them.
create policy store_shifts_select on public.store_shifts for select to authenticated
  using (private.can_access_store(store_id));
create policy store_shifts_write on public.store_shifts for all to authenticated
  using (private.can_manage_store(store_id))
  with check (org_id = private.auth_org() and private.can_manage_store(store_id));

create policy shift_assignments_select on public.shift_assignments for select to authenticated
  using (user_id = auth.uid() or private.can_access_store(private.shift_store(shift_id)));
create policy shift_assignments_write on public.shift_assignments for all to authenticated
  using (private.can_manage_store(private.shift_store(shift_id)))
  with check (org_id = private.auth_org() and private.can_manage_store(private.shift_store(shift_id)));

create policy shift_changes_select on public.shift_changes for select to authenticated
  using (user_id = auth.uid() or private.can_access_store(private.shift_store(shift_id)));
create policy shift_changes_write on public.shift_changes for all to authenticated
  using (private.can_manage_store(private.shift_store(shift_id)))
  with check (org_id = private.auth_org() and private.can_manage_store(private.shift_store(shift_id)));

-- Leave: the person sees their own; managers and owner see and set it for the org.
create policy staff_leave_select on public.staff_leave for select to authenticated
  using (private.auth_active() and org_id = private.auth_org()
         and (user_id = auth.uid() or private.has_role_at_least('manager')));
create policy staff_leave_write on public.staff_leave for all to authenticated
  using (private.auth_active() and org_id = private.auth_org() and private.has_role_at_least('manager'))
  with check (org_id = private.auth_org() and private.has_role_at_least('manager'));

revoke all on public.store_shifts, public.shift_assignments, public.shift_changes, public.staff_leave from anon;

-- Start every store with Opening and Closing; owners change times or add shifts per store.
insert into public.store_shifts (org_id, store_id, name, starts_at, ends_at, sort)
select s.org_id, s.id, v.name, v.st, v.en, v.sort
from public.stores s
cross join (values ('Opening', time '06:00', time '14:00', 0), ('Closing', time '14:00', time '22:00', 1)) as v(name, st, en, sort)
where s.active;
