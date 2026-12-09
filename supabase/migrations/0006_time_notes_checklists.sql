-- Step 8: clock in/out, missed-punch fixes, shift notes. Step 8b: opening/closing checklists.

create trigger audit_time_entries after insert or update on public.time_entries
  for each row execute function private.audit_row();

create or replace function public.clock_in(p_store uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.auth_org();
  v_tz text;
  v_id uuid;
begin
  if v_org is null or not private.can_access_store(p_store) then raise exception 'You can''t clock in at that store'; end if;
  if exists (select 1 from public.time_entries where user_id = auth.uid() and clock_out is null) then
    raise exception 'You''re already clocked in';
  end if;
  select timezone into v_tz from public.orgs where id = v_org;
  insert into public.time_entries (org_id, user_id, store_id, business_date)
  values (v_org, auth.uid(), p_store, (now() at time zone v_tz)::date)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.clock_out() returns void
language plpgsql security definer set search_path = '' as $$
declare v_entry public.time_entries;
begin
  select * into v_entry from public.time_entries where user_id = auth.uid() and clock_out is null;
  if v_entry.id is null then raise exception 'You''re not clocked in'; end if;
  update public.time_entries set clock_out = greatest(now(), v_entry.clock_in + interval '1 second') where id = v_entry.id;
  -- A one-shift cover ends when the shift ends.
  update public.cover_grants set ended_at = now()
   where user_id = auth.uid() and store_id = v_entry.store_id and ended_at is null;
end $$;

revoke all on function public.clock_in, public.clock_out from public, anon;
grant execute on function public.clock_in, public.clock_out to authenticated;

-- Missed-punch fixes ----------------------------------------------------------------
create table public.punch_fixes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  time_entry_id uuid not null references public.time_entries (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  store_id uuid not null references public.stores (id),
  field text not null check (field in ('clock_in', 'clock_out')),
  requested_time timestamptz not null,
  reason text not null check (length(trim(reason)) > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index punch_fixes_store_status_idx on public.punch_fixes (store_id, status);

create or replace function public.request_punch_fix(p_entry uuid, p_field text, p_time timestamptz, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.time_entries; v_id uuid;
begin
  select * into e from public.time_entries where id = p_entry;
  if e.id is null or e.user_id <> auth.uid() or not private.auth_active() then raise exception 'Time entry not found'; end if;
  if p_field not in ('clock_in', 'clock_out') then raise exception 'Pick clock in or clock out'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Add a reason'; end if;
  if p_time > now() + interval '5 minutes' then raise exception 'That time is in the future'; end if;
  insert into public.punch_fixes (org_id, time_entry_id, user_id, store_id, field, requested_time, reason)
  values (e.org_id, e.id, e.user_id, e.store_id, p_field, p_time, trim(p_reason))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.decide_punch_fix(p_fix uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.punch_fixes; e public.time_entries;
begin
  select * into f from public.punch_fixes where id = p_fix;
  if f.id is null or not private.can_manage_store(f.store_id) then raise exception 'Request not found'; end if;
  if f.user_id = auth.uid() then raise exception 'Someone else has to approve your own time fix'; end if;
  if f.status <> 'pending' then return; end if;  -- already decided (double tap)
  if p_approve then
    select * into e from public.time_entries where id = f.time_entry_id;
    if f.field = 'clock_in' then
      if e.clock_out is not null and f.requested_time >= e.clock_out then raise exception 'Clock in must be before clock out'; end if;
      update public.time_entries set clock_in = f.requested_time where id = e.id;
    else
      if f.requested_time <= e.clock_in then raise exception 'Clock out must be after clock in'; end if;
      update public.time_entries set clock_out = f.requested_time where id = e.id;
    end if;
  end if;
  update public.punch_fixes
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
   where id = f.id;
end $$;

revoke all on function public.request_punch_fix, public.decide_punch_fix from public, anon;
grant execute on function public.request_punch_fix, public.decide_punch_fix to authenticated;

-- Shift notes -------------------------------------------------------------------------
create table public.shift_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id),
  author_id uuid not null references public.profiles (id),
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index shift_notes_store_idx on public.shift_notes (store_id, created_at desc);

-- Checklists ---------------------------------------------------------------------------
create table public.checklist_tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid references public.stores (id) on delete cascade,  -- null = every store
  kind text not null check (kind in ('opening', 'closing')),
  label text not null check (length(trim(label)) between 1 and 200),
  sort_order int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index checklist_tasks_org_idx on public.checklist_tasks (org_id, kind);

create table public.checklist_ticks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id),
  task_id uuid not null references public.checklist_tasks (id),
  kind text not null check (kind in ('opening', 'closing')),
  label text not null,                 -- snapshot, in case the owner edits the task later
  user_id uuid not null references public.profiles (id),
  time_entry_id uuid references public.time_entries (id) on delete cascade,
  close_id uuid references public.closes (id) on delete cascade,
  done_at timestamptz not null default now(),
  check ((kind = 'opening' and time_entry_id is not null) or (kind = 'closing' and close_id is not null))
);
create unique index checklist_ticks_opening_uniq on public.checklist_ticks (time_entry_id, task_id) where kind = 'opening';
create unique index checklist_ticks_closing_uniq on public.checklist_ticks (close_id, task_id) where kind = 'closing';

create trigger audit_checklist_tasks after insert or update on public.checklist_tasks
  for each row execute function private.audit_row();

-- RLS ------------------------------------------------------------------------------------
alter table public.punch_fixes enable row level security;
alter table public.shift_notes enable row level security;
alter table public.checklist_tasks enable row level security;
alter table public.checklist_ticks enable row level security;

create policy punch_fixes_select on public.punch_fixes for select to authenticated
  using (private.auth_active() and (user_id = auth.uid() or private.can_manage_store(store_id)));

create policy shift_notes_select on public.shift_notes for select to authenticated
  using (private.can_access_store(store_id));
create policy shift_notes_insert on public.shift_notes for insert to authenticated
  with check (org_id = private.auth_org() and author_id = auth.uid() and private.can_access_store(store_id));

create policy tasks_select on public.checklist_tasks for select to authenticated
  using (private.auth_active() and org_id = private.auth_org() and (store_id is null or private.can_access_store(store_id)));
create policy tasks_insert on public.checklist_tasks for insert to authenticated
  with check (org_id = private.auth_org() and private.has_role_at_least('owner'));
create policy tasks_update on public.checklist_tasks for update to authenticated
  using (org_id = private.auth_org() and private.has_role_at_least('owner'))
  with check (org_id = private.auth_org() and private.has_role_at_least('owner'));

create policy ticks_select on public.checklist_ticks for select to authenticated
  using (private.can_access_store(store_id));
create policy ticks_insert on public.checklist_ticks for insert to authenticated
  with check (
    org_id = private.auth_org() and user_id = auth.uid() and private.can_access_store(store_id)
    and (close_id is null or private.close_editable(close_id))
    and (time_entry_id is null or exists (select 1 from public.time_entries t where t.id = time_entry_id and t.user_id = auth.uid()))
  );
create policy ticks_remove on public.checklist_ticks for delete to authenticated
  using (
    private.can_access_store(store_id)
    and (close_id is null or private.close_editable(close_id))
    and (time_entry_id is null or exists (select 1 from public.time_entries t where t.id = time_entry_id and t.user_id = auth.uid()))
  );

revoke all on public.punch_fixes, public.shift_notes, public.checklist_tasks, public.checklist_ticks from anon;
