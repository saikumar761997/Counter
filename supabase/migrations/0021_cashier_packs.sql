-- Sai, 2026-12-11: any staff member can put a new pack in a bin (packs sell out at night
-- when only cashiers are on). Same as 0013's activate_pack minus the shift-lead check, and it
-- remembers the bin's game itself.
create or replace function public.activate_pack(p_bin uuid, p_game_name text, p_price_cents bigint, p_pack_size integer, p_start_ticket integer, p_old_pack_finished boolean default true, p_game_no text default null, p_close_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  b public.bins;
  v_id uuid;
begin
  select * into b from public.bins where id = p_bin;
  if b.id is null or not private.can_access_store(b.store_id) then raise exception 'Bin not found'; end if;
  if not b.active then raise exception 'That bin is turned off'; end if;
  if coalesce(trim(p_game_name), '') = '' then raise exception 'Enter the game name'; end if;
  if p_start_ticket is null or p_pack_size is null or p_start_ticket < 1 or p_start_ticket > p_pack_size then
    raise exception 'Starting ticket must be between 1 and the pack size';
  end if;
  if p_close_id is not null and not private.close_editable(p_close_id) then
    raise exception 'That close is already submitted';
  end if;

  update public.packs
     set status = case when p_old_pack_finished then 'finished'::public.pack_status else 'removed'::public.pack_status end,
         finished_at = now()
   where bin_id = b.id and status = 'active';

  insert into public.packs (org_id, store_id, bin_id, game_name, game_no, price_cents, pack_size,
                            start_ticket, last_counted_ticket, activated_by, activated_in_close_id)
  values (b.org_id, b.store_id, b.id, trim(p_game_name), nullif(trim(p_game_no), ''), p_price_cents, p_pack_size,
          p_start_ticket, p_start_ticket, auth.uid(), p_close_id)
  returning id into v_id;
  -- The bin now carries this game, so the next New pack starts from it. Done here because
  -- cashiers can't edit bins directly.
  update public.bins
     set game_name = left(trim(p_game_name), 80), price_cents = p_price_cents
   where id = b.id and p_price_cents between 100 and 10000;
  return v_id;
end $$;
