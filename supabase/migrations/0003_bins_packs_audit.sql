-- Step 3: scratch bins, packs, carton brands, audit log.
-- Ticket numbers count DOWN to 1: a 150-ticket pack starts at 150. The bin shows
-- the next ticket to sell, so a finished pack sold exactly its last counted number.

create table public.bins (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id) on delete cascade,
  bin_no int not null check (bin_no between 1 and 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, bin_no)
);

create type public.pack_status as enum ('active', 'finished', 'removed');

create table public.packs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id) on delete cascade,
  bin_id uuid not null references public.bins (id) on delete cascade,
  game_name text not null,
  game_no text,
  price_cents bigint not null check (price_cents > 0),
  pack_size int not null check (pack_size between 1 and 1000),
  start_ticket int not null check (start_ticket between 1 and pack_size),
  -- Next ticket to sell as of the last submitted close (or start_ticket if none yet).
  last_counted_ticket int not null check (last_counted_ticket between 0 and pack_size),
  status public.pack_status not null default 'active',
  activated_by uuid references public.profiles (id),
  activated_at timestamptz not null default now(),
  activated_in_close_id uuid,
  finished_at timestamptz
);
create unique index packs_one_active_per_bin on public.packs (bin_id) where status = 'active';
create index packs_store_idx on public.packs (store_id, status);

create table public.carton_brands (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, name)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs (id),
  store_id uuid,
  actor_id uuid,
  at timestamptz not null default now(),
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  field text not null,
  old_value text,
  new_value text
);
create index audit_log_store_idx on public.audit_log (store_id, at desc);
create index audit_log_org_idx on public.audit_log (org_id, at desc);

-- One audit row per changed field (updates), one row per insert/delete.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) else '{}'::jsonb end;
  r jsonb := case when tg_op = 'DELETE' then o else n end;
  v_store uuid;
  v_row text;
  k text;
begin
  v_store := coalesce(
    r ->> 'store_id',
    case when tg_table_name = 'stores' then r ->> 'id' end,
    case when tg_table_name = 'profiles' then coalesce(n ->> 'home_store_id', o ->> 'home_store_id') end
  )::uuid;
  v_row := coalesce(r ->> 'id', concat_ws(':', r ->> 'user_id', r ->> 'store_id', r ->> 'kind'));

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at') and (n -> k) is distinct from (o -> k) then
        insert into public.audit_log (org_id, store_id, actor_id, table_name, row_id, action, field, old_value, new_value)
        values ((r ->> 'org_id')::uuid, v_store, auth.uid(), tg_table_name, v_row, 'update', k, o ->> k, n ->> k);
      end if;
    end loop;
  else
    insert into public.audit_log (org_id, store_id, actor_id, table_name, row_id, action, field, old_value, new_value)
    values ((r ->> 'org_id')::uuid, v_store, auth.uid(), tg_table_name, v_row, lower(tg_op), '*',
            case when tg_op = 'DELETE' then o::text end, case when tg_op = 'INSERT' then n::text end);
  end if;
  return null;
end $$;

create trigger audit_stores after insert or update or delete on public.stores
  for each row execute function private.audit_row();
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function private.audit_row();
create trigger audit_store_access after insert or delete on public.store_access
  for each row execute function private.audit_row();
create trigger audit_cover_grants after insert or update on public.cover_grants
  for each row execute function private.audit_row();
create trigger audit_bins after insert or update or delete on public.bins
  for each row execute function private.audit_row();
create trigger audit_packs after insert or update or delete on public.packs
  for each row execute function private.audit_row();
create trigger audit_carton_brands after insert or update or delete on public.carton_brands
  for each row execute function private.audit_row();

-- Activate a new pack in a bin. The old active pack (if any) is closed out in the
-- same transaction: 'finished' if sold out, otherwise 'removed'.
create or replace function public.activate_pack(
  p_bin uuid,
  p_game_name text,
  p_price_cents bigint,
  p_pack_size int,
  p_start_ticket int,
  p_old_pack_finished boolean default true,
  p_game_no text default null,
  p_close_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.bins;
  v_id uuid;
begin
  select * into b from public.bins where id = p_bin;
  if b.id is null or not private.can_access_store(b.store_id) then raise exception 'Bin not found'; end if;
  if not private.has_role_at_least('shift_lead') then raise exception 'Only shift leads, managers and owners activate packs'; end if;
  if not b.active then raise exception 'That bin is turned off'; end if;
  if coalesce(trim(p_game_name), '') = '' then raise exception 'Enter the game name'; end if;
  if p_start_ticket is null or p_pack_size is null or p_start_ticket < 1 or p_start_ticket > p_pack_size then
    raise exception 'Starting ticket must be between 1 and the pack size';
  end if;

  update public.packs
     set status = case when p_old_pack_finished then 'finished'::public.pack_status else 'removed'::public.pack_status end,
         last_counted_ticket = case when p_old_pack_finished then 0 else last_counted_ticket end,
         finished_at = now()
   where bin_id = b.id and status = 'active';

  insert into public.packs (org_id, store_id, bin_id, game_name, game_no, price_cents, pack_size,
                            start_ticket, last_counted_ticket, activated_by, activated_in_close_id)
  values (b.org_id, b.store_id, b.id, trim(p_game_name), nullif(trim(p_game_no), ''), p_price_cents, p_pack_size,
          p_start_ticket, p_start_ticket, auth.uid(), p_close_id)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.activate_pack from public, anon;
grant execute on function public.activate_pack to authenticated;

-- RLS ------------------------------------------------------------------------

alter table public.bins enable row level security;
alter table public.packs enable row level security;
alter table public.carton_brands enable row level security;
alter table public.audit_log enable row level security;

create policy bins_select on public.bins for select to authenticated
  using (private.can_access_store(store_id));
create policy bins_insert on public.bins for insert to authenticated
  with check (org_id = private.auth_org() and private.can_manage_store(store_id));
create policy bins_update on public.bins for update to authenticated
  using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));

-- Packs are created only through activate_pack(); managers may correct them.
create policy packs_select on public.packs for select to authenticated
  using (private.can_access_store(store_id));
create policy packs_update on public.packs for update to authenticated
  using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));

create policy cartons_select on public.carton_brands for select to authenticated
  using (private.can_access_store(store_id));
create policy cartons_insert on public.carton_brands for insert to authenticated
  with check (org_id = private.auth_org() and private.can_manage_store(store_id));
create policy cartons_update on public.carton_brands for update to authenticated
  using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));

create policy audit_select on public.audit_log for select to authenticated
  using (
    private.auth_active() and org_id = private.auth_org()
    and (private.has_role_at_least('owner') or (store_id is not null and private.can_manage_store(store_id)))
  );
-- No insert/update/delete policies on audit_log: only triggers write it, nothing edits it.

revoke all on public.bins, public.packs, public.carton_brands, public.audit_log from anon;
revoke insert, update, delete on public.audit_log from authenticated;
