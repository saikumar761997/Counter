-- Fixes from Sai's review (Dec 8): no auto clock-in for managers/owners, no overlapping or
-- future time entries, no submitting an unfinished close, change safe as roll/bundle counts.

-- 1. Time entries: never in the future, never overlapping for the same person ----------------
create extension if not exists btree_gist with schema extensions;

create or replace function private.guard_time_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.clock_in > now() + interval '2 minutes'
     and (tg_op = 'INSERT' or new.clock_in is distinct from old.clock_in) then
    raise exception 'Clock-in time can''t be in the future';
  end if;
  if new.clock_out is not null and new.clock_out > now() + interval '2 minutes'
     and (tg_op = 'INSERT' or new.clock_out is distinct from old.clock_out) then
    raise exception 'Clock-out time can''t be in the future';
  end if;
  if exists (
    select 1 from public.time_entries t
     where t.user_id = new.user_id and t.id <> new.id
       and tstzrange(t.clock_in, coalesce(t.clock_out, 'infinity'::timestamptz))
           && tstzrange(new.clock_in, coalesce(new.clock_out, 'infinity'::timestamptz))
  ) then
    raise exception 'That time overlaps another shift on this timesheet';
  end if;
  return new;
end $$;

create trigger time_entries_guard before insert or update on public.time_entries
  for each row execute function private.guard_time_entry();

-- Backstop for races between two phones.
alter table public.time_entries add constraint time_entries_no_overlap
  exclude using gist (user_id with =, tstzrange(clock_in, coalesce(clock_out, 'infinity'::timestamptz)) with &&);

create or replace function public.request_punch_fix(p_entry uuid, p_field text, p_time timestamptz, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.time_entries; v_id uuid;
begin
  select * into e from public.time_entries where id = p_entry;
  if e.id is null or e.user_id <> auth.uid() or not private.auth_active() then raise exception 'Time entry not found'; end if;
  if p_field not in ('clock_in', 'clock_out') then raise exception 'Pick clock in or clock out'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Add a reason'; end if;
  if p_time > now() + interval '1 minute' then raise exception 'That time is in the future'; end if;
  if p_field = 'clock_out' and p_time <= e.clock_in then raise exception 'Clock out must be after clock in'; end if;
  if p_field = 'clock_in' and e.clock_out is not null and p_time >= e.clock_out then raise exception 'Clock in must be before clock out'; end if;
  insert into public.punch_fixes (org_id, time_entry_id, user_id, store_id, field, requested_time, reason)
  values (e.org_id, e.id, e.user_id, e.store_id, p_field, p_time, trim(p_reason))
  returning id into v_id;
  return v_id;
end $$;

-- 2. start_close: only cashiers and shift leads get clocked in by opening a close -------------
create or replace function public.start_close(p_store uuid, p_close_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.auth_org();
  v_works boolean := private.auth_role()::text in ('cashier', 'shift_lead');
  v_tz text;
  v_entry public.time_entries;
  v_existing uuid;
  v_last_close timestamptz;
  v_shift_start timestamptz;
  v_date date;
begin
  if v_org is null or not private.can_access_store(p_store) then raise exception 'You don''t have access to that store'; end if;
  select timezone into v_tz from public.orgs where id = v_org;

  select * into v_entry from public.time_entries where user_id = auth.uid() and clock_out is null;
  if v_works then
    if v_entry.id is null then
      insert into public.time_entries (org_id, user_id, store_id, business_date, note)
      values (v_org, auth.uid(), p_store, (now() at time zone v_tz)::date,
              'Clocked in automatically when the close started')
      returning * into v_entry;
    elsif v_entry.store_id <> p_store then
      raise exception 'You''re clocked in at another store. Clock out there first.';
    end if;
  end if;
  -- Managers and owners can open a draft to view or help without touching their timesheet.

  select id into v_existing from public.closes where store_id = p_store and status = 'draft';
  if v_existing is not null then return v_existing; end if;
  select id into v_existing from public.closes where id = p_close_id;
  if v_existing is not null then return v_existing; end if;

  select max(submitted_at) into v_last_close from public.closes where store_id = p_store and status = 'submitted';
  select coalesce(v_last_close, min(clock_in)), min(business_date) into v_shift_start, v_date
    from public.time_entries where store_id = p_store and clock_out is null;
  v_shift_start := coalesce(v_shift_start, now());
  v_date := coalesce(v_date, (v_shift_start at time zone v_tz)::date);

  insert into public.closes (id, org_id, store_id, business_date, shift_started_at, started_by)
  values (p_close_id, v_org, p_store, v_date, v_shift_start, auth.uid());

  insert into public.close_bin_counts (close_id, org_id, store_id, bin_id, bin_no, pack_id, price_cents, last_ticket)
  select p_close_id, v_org, p_store, b.id, b.bin_no, sp.id, sp.price_cents, sp.last_counted_ticket
  from public.bins b
  left join lateral (
    select p.* from public.packs p
    where p.bin_id = b.id
      and p.activated_at <= v_shift_start
      and (p.status = 'active' or p.finished_at > v_shift_start)
    order by p.activated_at desc limit 1
  ) sp on true
  where b.store_id = p_store and b.active;

  insert into public.close_carton_counts (close_id, org_id, brand_id, brand_name, previous_count)
  select p_close_id, v_org, cb.id, cb.name,
         (select cc.remaining from public.close_carton_counts cc
            join public.closes c on c.id = cc.close_id
           where cc.brand_id = cb.id and c.status = 'submitted'
           order by c.submitted_at desc limit 1)
  from public.carton_brands cb
  where cb.store_id = p_store and cb.active;

  return p_close_id;
exception when unique_violation then
  select id into v_existing from public.closes where store_id = p_store and status = 'draft';
  return coalesce(v_existing, p_close_id);
end $$;

-- 3. A close can't be submitted with the till report, drawer count or cartons empty ------------
create or replace function private.guard_close_complete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    if new.pos_scratch_cents is null or new.pos_online_cents is null or new.pos_payouts_cents is null
       or new.pos_cash_sales_cents is null or new.begin_till_cents is null then
      raise exception 'Not finished: fill in the till report';
    end if;
    if new.counted_drawer_cents is null then raise exception 'Not finished: fill in the drawer count'; end if;
    if exists (select 1 from public.close_carton_counts where close_id = new.id and remaining is null) then
      raise exception 'Not finished: count the cartons';
    end if;
  end if;
  return new;
end $$;

create trigger closes_complete before update on public.closes
  for each row execute function private.guard_close_complete();

-- 4. Change safe: counts of rolls/bundles; each store sets what one roll/bundle is worth -------
alter table public.stores add column change_safe_units jsonb not null
  default '{"1c":50,"5c":200,"10c":500,"25c":1000,"1":2500,"5":12500,"10":25000}'::jsonb;
alter table public.closes add column change_safe_counts jsonb not null default '{}'::jsonb;
