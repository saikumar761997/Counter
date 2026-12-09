-- Owner redesign (Dec 9): employees fix their own time with no reason and no approval,
-- managers can clock out a forgotten punch, and submitting a close no longer clocks the
-- submitter out (they choose "Clock out" or "Keep working" afterwards).

-- 1. Edit tracking on time entries -------------------------------------------------------
alter table public.time_entries
  add column if not exists edited_at timestamptz,
  add column if not exists edited_by uuid references public.profiles (id),
  add column if not exists orig_clock_in timestamptz,
  add column if not exists orig_clock_out timestamptz,
  add column if not exists added_by_employee boolean not null default false,
  -- Minutes the employee moved the shift (or the length of a shift they added).
  add column if not exists edit_minutes int not null default 0,
  add column if not exists edit_seen_at timestamptz;

create trigger audit_time_entries_delete after delete on public.time_entries
  for each row execute function private.audit_row();

-- Employees can fix shifts that started in the last 7 days.
create or replace function private.time_fix_window() returns interval
language sql immutable as $$ select interval '7 days' $$;

-- 2. Fix my own time ---------------------------------------------------------------------
create or replace function public.fix_my_time(p_entry uuid, p_clock_in timestamptz, p_clock_out timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.time_entries;
  v_orig_in timestamptz;
  v_orig_out timestamptz;
  v_minutes int;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or e.user_id <> auth.uid() or not private.auth_active() then raise exception 'Shift not found'; end if;
  if p_clock_in is null then raise exception 'Enter the time you started'; end if;
  if least(e.clock_in, p_clock_in) < now() - private.time_fix_window() then
    raise exception 'Shifts older than 7 days can only be fixed by a manager';
  end if;
  if p_clock_out is not null and p_clock_out <= p_clock_in then raise exception 'End time must be after start time'; end if;
  if p_clock_out is not null and p_clock_out - p_clock_in > interval '16 hours' then
    raise exception 'A shift can''t be longer than 16 hours';
  end if;
  if p_clock_in = e.clock_in and p_clock_out is not distinct from e.clock_out then return; end if;

  v_orig_in := coalesce(e.orig_clock_in, e.clock_in);
  v_orig_out := case when e.edited_at is null then e.clock_out else e.orig_clock_out end;
  if e.added_by_employee then
    v_minutes := extract(epoch from (coalesce(p_clock_out, now()) - p_clock_in))::int / 60;
  else
    v_minutes := abs(extract(epoch from (p_clock_in - v_orig_in))::int) / 60
               + case when v_orig_out is null or p_clock_out is null then 0
                      else abs(extract(epoch from (p_clock_out - v_orig_out))::int) / 60 end;
  end if;

  update public.time_entries
     set clock_in = p_clock_in,
         clock_out = p_clock_out,
         orig_clock_in = v_orig_in,
         orig_clock_out = v_orig_out,
         edited_at = now(),
         edited_by = auth.uid(),
         edit_minutes = v_minutes,
         edit_seen_at = null
   where id = e.id;

  if p_clock_out is not null and e.clock_out is null then
    update public.cover_grants set ended_at = now()
     where user_id = auth.uid() and store_id = e.store_id and ended_at is null;
  end if;
end $$;

-- 3. Add a shift I forgot to clock in for ---------------------------------------------------
create or replace function public.add_missed_shift(p_store uuid, p_clock_in timestamptz, p_clock_out timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.auth_org();
  v_tz text;
  v_id uuid;
begin
  if v_org is null or not private.can_access_store(p_store) then raise exception 'You can''t add time at that store'; end if;
  if p_clock_in is null or p_clock_out is null then raise exception 'Enter when you started and finished'; end if;
  if p_clock_out <= p_clock_in then raise exception 'End time must be after start time'; end if;
  if p_clock_out - p_clock_in > interval '16 hours' then raise exception 'A shift can''t be longer than 16 hours'; end if;
  if p_clock_in < now() - private.time_fix_window() then raise exception 'Shifts older than 7 days can only be added by a manager'; end if;
  select timezone into v_tz from public.orgs where id = v_org;
  insert into public.time_entries (org_id, user_id, store_id, business_date, clock_in, clock_out, note,
                                   added_by_employee, edited_at, edited_by, edit_minutes)
  values (v_org, auth.uid(), p_store, (p_clock_in at time zone v_tz)::date, p_clock_in, p_clock_out,
          'Added by employee', true, now(), auth.uid(),
          extract(epoch from (p_clock_out - p_clock_in))::int / 60)
  returning id into v_id;
  return v_id;
end $$;

-- 4. Manager: clock out a forgotten punch ---------------------------------------------------
create or replace function public.manager_clock_out(p_entry uuid, p_time timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.time_entries;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or not private.can_manage_store(e.store_id) then raise exception 'Shift not found'; end if;
  if e.clock_out is not null then return; end if;  -- already clocked out (double tap)
  if p_time is null or p_time <= e.clock_in then raise exception 'Clock-out must be after they clocked in'; end if;
  update public.time_entries
     set clock_out = least(p_time, now()),
         orig_clock_in = coalesce(orig_clock_in, clock_in),
         edited_at = now(),
         edited_by = auth.uid()
   where id = e.id;
  update public.cover_grants set ended_at = now()
   where user_id = e.user_id and store_id = e.store_id and ended_at is null;
end $$;

-- 5. Manager: mark a big employee edit as seen, or undo it -------------------------------------
create or replace function public.review_time_edit(p_entry uuid, p_undo boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.time_entries;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if e.id is null or not private.can_manage_store(e.store_id) then raise exception 'Shift not found'; end if;
  if e.edited_at is null then return; end if;
  if not p_undo then
    update public.time_entries set edit_seen_at = now() where id = e.id;
  elsif e.added_by_employee then
    delete from public.time_entries where id = e.id;
  else
    update public.time_entries
       set clock_in = e.orig_clock_in,
           clock_out = e.orig_clock_out,
           edit_minutes = 0,
           edit_seen_at = now(),
           edited_at = now(),
           edited_by = auth.uid()
     where id = e.id;
  end if;
end $$;

revoke all on function public.fix_my_time, public.add_missed_shift, public.manager_clock_out, public.review_time_edit
  from public, anon;
grant execute on function public.fix_my_time, public.add_missed_shift, public.manager_clock_out, public.review_time_edit
  to authenticated;

-- 6. Submitting a close no longer clocks the submitter out ------------------------------------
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

  if c.pos_scratch_cents is null or c.pos_cash_sales_cents is null or c.begin_till_cents is null
     or c.counted_drawer_cents is null then
    raise exception 'Some numbers are missing. Go back and fill in the till report and drawer count.';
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
        when b.pack_finished or b.start_status = 'finished' then coalesce(b.last_ticket, 0)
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
  v_lottery := c.pos_scratch_cents - v_counted;
  v_cash := c.counted_drawer_cents - (c.begin_till_cents + c.pos_cash_sales_cents - v_drops);
  v_balanced := abs(v_lottery) <= v_tol and abs(v_cash) <= v_tol;

  if (p_result ->> 'counted_scratch_cents')::bigint <> v_counted
     or (p_result ->> 'lottery_over_short_cents')::bigint <> v_lottery
     or (p_result ->> 'cash_over_short_cents')::bigint <> v_cash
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
