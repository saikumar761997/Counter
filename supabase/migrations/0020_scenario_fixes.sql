-- Fixes found by the store-scenario tests (2026-12-11).
-- 1. start_close: the close's business day ignored "tonight". An owner closing alone got the
--    previous close's date, and a forgotten clock-out from days ago dated tonight's close to
--    that old day (so it dropped off the owner's Today). Now: the day of a clock-in from the
--    current shift (last 16 hours), else tonight (before 5 AM counts as the night before).
-- 2. submit_close: when a manager fixes the latest close after the next one already
--    started, the open close's starting ticket numbers follow the fix.

create or replace function public.start_close(p_store uuid, p_close_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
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

  select id into v_existing from public.closes where store_id = p_store and status = 'draft';
  if v_existing is not null then return v_existing; end if;
  select id into v_existing from public.closes where id = p_close_id;
  if v_existing is not null then return v_existing; end if;

  select max(submitted_at) into v_last_close from public.closes where store_id = p_store and status = 'submitted';
  select coalesce(v_last_close, min(clock_in)) into v_shift_start
    from public.time_entries where store_id = p_store and clock_out is null;
  v_shift_start := coalesce(v_shift_start, now());
  -- The business day: an overnight shift that clocked in before midnight keeps its day.
  -- Only clock-ins from the current shift count, so a forgotten punch from days ago doesn't.
  select min(business_date) into v_date
    from public.time_entries
   where store_id = p_store and clock_out is null and clock_in > now() - interval '16 hours';
  v_date := coalesce(v_date, ((now() at time zone v_tz) - interval '5 hours')::date);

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

create or replace function public.submit_close(p_close uuid, p_bins jsonb, p_result jsonb, p_flags jsonb, p_note text default null, p_resave boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.closes;
  v_tol bigint;
  v_counted bigint;
  v_drops bigint;
  v_cash bigint;
  v_lottery bigint;
  v_balanced boolean;
  b record;
  v_given jsonb;
  v_expected int;
  v_is_latest boolean;
begin
  select * into c from public.closes where id = p_close for update;
  if c.id is null or not private.can_access_store(c.store_id) then raise exception 'Close not found'; end if;

  if c.status = 'submitted' and not p_resave then
    return jsonb_build_object('id', c.id, 'status', 'submitted', 'already', true);
  end if;
  if p_resave and (c.status <> 'submitted' or not private.can_manage_store(c.store_id)) then
    raise exception 'Only a manager can change a submitted close';
  end if;

  if c.counted_drawer_cents is null then
    raise exception 'Some numbers are missing. Go back and fill in the drawer count.';
  end if;

  select tolerance_cents into v_tol from public.stores where id = c.store_id;

  for b in
    select cbc.*, sp.status as start_status,
           exists (select 1 from public.packs np
                   where np.bin_id = cbc.bin_id and np.id is distinct from cbc.pack_id
                     and np.status = 'active' and np.activated_at > c.shift_started_at) as has_new
    from public.close_bin_counts cbc
    left join public.packs sp on sp.id = cbc.pack_id
    where cbc.close_id = c.id
  loop
    v_given := null;
    select e into v_given from jsonb_array_elements(p_bins) e where e ->> 'bin_id' = b.bin_id::text;
    if v_given is null then raise exception 'Bin % is missing from the result. Try again.', b.bin_no; end if;
    if not b.has_new then
      v_expected := case
        when b.pack_id is null then 0
        when b.pack_finished or b.start_status = 'finished' then coalesce(b.last_ticket + 1, 0)
        when b.now_ticket is null then 0
        when b.now_ticket > b.last_ticket then 0
        else b.last_ticket - b.now_ticket end;
      if (v_given ->> 'sold')::int <> v_expected
         or (v_given ->> 'amount_cents')::bigint <> v_expected * coalesce(b.price_cents, 0) then
        raise exception 'Bin % changed while you were submitting. Check it and try again.', b.bin_no;
      end if;
    end if;
  end loop;

  select coalesce(sum((e ->> 'amount_cents')::bigint), 0) into v_counted from jsonb_array_elements(p_bins) e;
  select coalesce(sum(amount_cents), 0) into v_drops from public.safe_drops where close_id = c.id;
  -- Till report is optional (off in the app since 2026-12-10). Without it there is
  -- nothing to compare against, so over/short stays null and the close counts as balanced.
  if c.pos_scratch_cents is null then
    v_lottery := null;
    v_cash := null;
    v_balanced := true;
  else
    v_lottery := c.pos_scratch_cents - v_counted;
    v_cash := c.counted_drawer_cents - (coalesce(c.begin_till_cents, 0) + coalesce(c.pos_cash_sales_cents, 0) - v_drops);
    v_balanced := abs(v_lottery) <= v_tol and abs(v_cash) <= v_tol;
  end if;

  if (p_result ->> 'counted_scratch_cents')::bigint <> v_counted
     or (p_result ->> 'lottery_over_short_cents')::bigint is distinct from v_lottery
     or (p_result ->> 'cash_over_short_cents')::bigint is distinct from v_cash
     or (p_result ->> 'balanced')::boolean <> v_balanced then
    raise exception 'The numbers changed while you were submitting. Open the result again and resubmit.';
  end if;
  if not v_balanced and coalesce(trim(p_note), '') = '' and not p_resave then
    raise exception 'Add a short note before submitting a close that isn''t balanced.';
  end if;

  perform set_config('counter.submitting', 'on', true);

  update public.close_bin_counts cbc
     set sold = (e ->> 'sold')::int, amount_cents = (e ->> 'amount_cents')::bigint
    from jsonb_array_elements(p_bins) e
   where cbc.close_id = c.id and cbc.bin_id = (e ->> 'bin_id')::uuid;

  select not exists (select 1 from public.closes x where x.store_id = c.store_id and x.status = 'submitted'
                     and x.id <> c.id and x.submitted_at > coalesce(c.submitted_at, now()))
    into v_is_latest;
  if v_is_latest then
    update public.packs p
       set last_counted_ticket = coalesce(cbc.now_ticket, p.start_ticket)
      from public.close_bin_counts cbc
     where cbc.close_id = c.id and p.bin_id = cbc.bin_id and p.status = 'active'
       and p.id is distinct from cbc.pack_id and p.activated_at > c.shift_started_at
       and coalesce(cbc.now_ticket, p.start_ticket) <= p.start_ticket;
    update public.packs p
       set last_counted_ticket = cbc.now_ticket
      from public.close_bin_counts cbc
     where cbc.close_id = c.id and p.id = cbc.pack_id and p.status = 'active'
       and cbc.now_ticket is not null and cbc.now_ticket <= cbc.last_ticket and not cbc.pack_finished;
    update public.packs p
       set status = 'finished', finished_at = now(), last_counted_ticket = 0
      from public.close_bin_counts cbc
     where cbc.close_id = c.id and p.id = cbc.pack_id and p.status = 'active' and cbc.pack_finished;
    -- A manager fixing the latest close after the next one already started (a safe drop
    -- opens it early): the open close's starting numbers follow the fix.
    if p_resave then
      update public.close_bin_counts d
         set last_ticket = p.last_counted_ticket
        from public.closes dc, public.packs p
       where dc.store_id = c.store_id and dc.status = 'draft' and d.close_id = dc.id
         and p.id = d.pack_id and p.status = 'active';
    end if;
  end if;

  update public.closes
     set status = 'submitted',
         submitted_by = case when p_resave then submitted_by else auth.uid() end,
         submitted_at = case when p_resave then submitted_at else now() end,
         note = case when p_resave then note else nullif(trim(p_note), '') end,
         counted_scratch_cents = v_counted,
         lottery_over_short_cents = v_lottery,
         cash_over_short_cents = v_cash,
         balanced = v_balanced,
         result = p_result,
         updated_at = now()
   where id = c.id;

  update public.flags set status = 'superseded' where close_id = c.id and status = 'open';
  insert into public.flags (org_id, store_id, close_id, bin_no, kind, severity, message)
  select c.org_id, c.store_id, c.id, nullif(e ->> 'bin_no', '')::int, e ->> 'kind', e ->> 'severity', e ->> 'message'
  from jsonb_array_elements(coalesce(p_flags, '[]'::jsonb)) e;

  if not p_resave then
    insert into public.close_participants (close_id, org_id, user_id, submitted)
    select distinct c.id, c.org_id, t.user_id, t.user_id = auth.uid()
    from public.time_entries t
    where t.store_id = c.store_id and (t.clock_out is null or t.clock_out > c.shift_started_at)
    on conflict do nothing;
    insert into public.close_participants (close_id, org_id, user_id, submitted)
    values (c.id, c.org_id, auth.uid(), true)
    on conflict (close_id, user_id) do update set submitted = true;
    -- The submitter stays clocked in; the result screen asks "Clock out" or "Keep working".
  end if;

  perform set_config('counter.submitting', 'off', true);
  return jsonb_build_object('id', c.id, 'status', 'submitted', 'already', false, 'balanced', v_balanced);
end $$;
