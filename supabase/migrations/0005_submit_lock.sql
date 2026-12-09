-- Step 6: submit (idempotent), lock, flags, participants, clock-out, manager edits with audit.

create table public.close_participants (
  close_id uuid not null references public.closes (id) on delete cascade,
  org_id uuid not null references public.orgs (id),
  user_id uuid not null references public.profiles (id),
  submitted boolean not null default false,
  primary key (close_id, user_id)
);

create table public.flags (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id),
  close_id uuid not null references public.closes (id) on delete cascade,
  bin_no int,
  kind text not null,
  severity text not null check (severity in ('alert', 'warning')),
  message text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'superseded')),
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);
create index flags_store_status_idx on public.flags (store_id, status);
create index flags_close_idx on public.flags (close_id);

-- Shared audit writer -------------------------------------------------------------
create or replace function private.audit_write(p_op text, p_table text, o jsonb, n jsonb, p_store uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when p_op = 'DELETE' then o else n end;
  v_row text := coalesce(r ->> 'id', concat_ws(':', r ->> 'close_id', r ->> 'bin_id', r ->> 'brand_id'));
  k text;
begin
  if p_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at') and (n -> k) is distinct from (o -> k) then
        insert into public.audit_log (org_id, store_id, actor_id, table_name, row_id, action, field, old_value, new_value)
        values ((r ->> 'org_id')::uuid, p_store, auth.uid(), p_table, v_row, 'update', k, o ->> k, n ->> k);
      end if;
    end loop;
  else
    insert into public.audit_log (org_id, store_id, actor_id, table_name, row_id, action, field, old_value, new_value)
    values ((r ->> 'org_id')::uuid, p_store, auth.uid(), p_table, v_row, lower(p_op), '*',
            case when p_op = 'DELETE' then o::text end, case when p_op = 'INSERT' then n::text end);
  end if;
end $$;

-- Lock + audit for closes and their rows once submitted ------------------------------
create or replace function private.guard_locked_close() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) else '{}'::jsonb end;
  v_close uuid := coalesce(n ->> 'close_id', o ->> 'close_id', n ->> 'id', o ->> 'id')::uuid;
  c record;
begin
  if tg_table_name = 'closes' then
    if o ->> 'status' is distinct from 'submitted' then
      return case when tg_op = 'DELETE' then old else new end;  -- draft edits and the submit itself
    end if;
    select (o ->> 'store_id')::uuid as store_id into c;
  else
    select cl.store_id, cl.status into c from public.closes cl where cl.id = v_close;
    if c.status is distinct from 'submitted' then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
  end if;

  -- Submitted: only managers/owners of the store (or the submit RPC itself, which sets this flag).
  if coalesce(current_setting('counter.submitting', true), '') <> 'on'
     and not private.can_manage_store(c.store_id) then
    raise exception 'This close is submitted and locked. Ask a manager to change it.';
  end if;
  perform private.audit_write(tg_op, tg_table_name, o, n, c.store_id);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger closes_lock before update or delete on public.closes
  for each row execute function private.guard_locked_close();
create trigger cbc_lock before insert or update or delete on public.close_bin_counts
  for each row execute function private.guard_locked_close();
create trigger drops_lock before insert or update or delete on public.safe_drops
  for each row execute function private.guard_locked_close();
create trigger ccc_lock before insert or update or delete on public.close_carton_counts
  for each row execute function private.guard_locked_close();

-- Managers may edit submitted closes at their stores (every change is audited above).
create or replace function private.close_manager_editable(p_close uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.closes c
                 where c.id = p_close and c.status = 'submitted' and private.can_manage_store(c.store_id))
$$;
grant execute on all functions in schema private to authenticated;

create policy closes_update_manager on public.closes for update to authenticated
  using (status = 'submitted' and private.can_manage_store(store_id))
  with check (status = 'submitted' and private.can_manage_store(store_id));
create policy cbc_update_manager on public.close_bin_counts for update to authenticated
  using (private.close_manager_editable(close_id)) with check (private.close_manager_editable(close_id));
create policy drops_insert_manager on public.safe_drops for insert to authenticated
  with check (org_id = private.auth_org() and private.close_manager_editable(close_id));
create policy drops_update_manager on public.safe_drops for update to authenticated
  using (private.close_manager_editable(close_id)) with check (private.close_manager_editable(close_id));
create policy drops_delete_manager on public.safe_drops for delete to authenticated
  using (private.close_manager_editable(close_id));
create policy ccc_update_manager on public.close_carton_counts for update to authenticated
  using (private.close_manager_editable(close_id)) with check (private.close_manager_editable(close_id));

-- Submit -------------------------------------------------------------------------------
-- The app computes the result with lib/close-math.ts; this function re-checks every
-- number it can (bin sold counts, totals, cash, balanced) so a tampered request fails.
create or replace function public.submit_close(
  p_close uuid,
  p_bins jsonb,      -- [{bin_id, sold, amount_cents}]
  p_result jsonb,    -- {counted_scratch_cents, lottery_over_short_cents, cash_over_short_cents, balanced, headline, checks, recheck_bins}
  p_flags jsonb,     -- [{kind, severity, message, bin_no}]
  p_note text default null,
  p_resave boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
    -- Double tap / retry: already done, same answer.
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

  -- Re-check each bin that had no new pack this shift.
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

  -- Carry counts forward only from the store's newest close.
  select not exists (select 1 from public.closes x where x.store_id = c.store_id and x.status = 'submitted'
                     and x.id <> c.id and x.submitted_at > coalesce(c.submitted_at, now()))
    into v_is_latest;
  if v_is_latest then
    -- New packs: next ticket is what was counted (or its start if untouched).
    update public.packs p
       set last_counted_ticket = coalesce(cbc.now_ticket, p.start_ticket)
      from public.close_bin_counts cbc
     where cbc.close_id = c.id and p.bin_id = cbc.bin_id and p.status = 'active'
       and p.id is distinct from cbc.pack_id and p.activated_at > c.shift_started_at
       and coalesce(cbc.now_ticket, p.start_ticket) <= p.start_ticket;
    -- Same pack: move forward to the counted number (never backwards).
    update public.packs p
       set last_counted_ticket = cbc.now_ticket
      from public.close_bin_counts cbc
     where cbc.close_id = c.id and p.id = cbc.pack_id and p.status = 'active'
       and cbc.now_ticket is not null and cbc.now_ticket <= cbc.last_ticket and not cbc.pack_finished;
    -- "Pack finished" toggle: the bin is now empty.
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

  -- Open flags are superseded on a manager re-save; resolved ones are kept.
  update public.flags set status = 'superseded' where close_id = c.id and status = 'open';
  insert into public.flags (org_id, store_id, close_id, bin_no, kind, severity, message)
  select c.org_id, c.store_id, c.id, nullif(e ->> 'bin_no', '')::int, e ->> 'kind', e ->> 'severity', e ->> 'message'
  from jsonb_array_elements(coalesce(p_flags, '[]'::jsonb)) e;

  if not p_resave then
    -- Everyone on this shift at this store appears on the close.
    insert into public.close_participants (close_id, org_id, user_id, submitted)
    select distinct c.id, c.org_id, t.user_id, t.user_id = auth.uid()
    from public.time_entries t
    where t.store_id = c.store_id and (t.clock_out is null or t.clock_out > c.shift_started_at)
    on conflict do nothing;
    insert into public.close_participants (close_id, org_id, user_id, submitted)
    values (c.id, c.org_id, auth.uid(), true)
    on conflict (close_id, user_id) do update set submitted = true;

    -- Submitting clocks the submitter out and ends their cover at this store.
    update public.time_entries set clock_out = now()
     where user_id = auth.uid() and clock_out is null;
    update public.cover_grants set ended_at = now()
     where user_id = auth.uid() and store_id = c.store_id and ended_at is null;
  end if;

  perform set_config('counter.submitting', 'off', true);
  return jsonb_build_object('id', c.id, 'status', 'submitted', 'already', false, 'balanced', v_balanced);
end $$;

revoke all on function public.submit_close from public, anon;
grant execute on function public.submit_close to authenticated;

-- Resolve a flag (manager/owner) --------------------------------------------------------
create or replace function public.resolve_flag(p_flag uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.flags;
begin
  select * into f from public.flags where id = p_flag;
  if f.id is null or not private.can_manage_store(f.store_id) then raise exception 'Flag not found'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Add a short note about what you found'; end if;
  update public.flags set status = 'resolved', resolved_by = auth.uid(), resolved_at = now(), resolution_note = trim(p_note)
   where id = p_flag;
  insert into public.audit_log (org_id, store_id, actor_id, table_name, row_id, action, field, old_value, new_value)
  values (f.org_id, f.store_id, auth.uid(), 'flags', f.id::text, 'update', 'status', 'open', 'resolved: ' || trim(p_note));
end $$;
revoke all on function public.resolve_flag from public, anon;
grant execute on function public.resolve_flag to authenticated;

-- RLS ------------------------------------------------------------------------------
alter table public.close_participants enable row level security;
alter table public.flags enable row level security;

create policy participants_select on public.close_participants for select to authenticated
  using (private.close_visible(close_id));
create policy flags_select on public.flags for select to authenticated
  using (private.can_access_store(store_id));

revoke all on public.close_participants, public.flags from anon;
