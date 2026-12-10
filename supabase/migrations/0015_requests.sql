-- Messages to the owner become requests that stay until they're done (Sai, 2026-12-10):
-- Got it = seen, Done = finished (kept in a Done list). Staff at the store can ★ bump an
-- open request instead of sending it again. Owner/manager can reply on a request.

alter table public.owner_messages
  add column done_at timestamptz,
  add column done_by uuid references public.profiles (id),
  add column bumps int not null default 0,
  add column last_bumped_at timestamptz,
  add column last_bumped_by uuid references public.profiles (id);
create index owner_messages_open_idx on public.owner_messages (store_id, created_at desc) where done_at is null;

-- Staff see their own requests plus their store's open ones (so they bump, not resend).
alter policy owner_messages_select on public.owner_messages
  using (
    private.auth_active() and (
      author_id = auth.uid()
      or private.can_manage_store(store_id)
      or (done_at is null and private.can_access_store(store_id))
    )
  );
alter policy owner_messages_insert on public.owner_messages
  with check (
    org_id = private.auth_org() and author_id = auth.uid() and private.can_access_store(store_id)
    and seen_at is null and seen_by is null and done_at is null and done_by is null
    and bumps = 0 and last_bumped_at is null and last_bumped_by is null
    and not exists (
      select 1 from unnest(photo_paths) p
      where split_part(p, '/', 1) <> org_id::text or split_part(p, '/', 2) <> store_id::text
    )
  );

-- Photos: anyone at the store can see them (business cards, invoices), not just the sender.
alter policy message_photos_read on storage.objects
  using (
    bucket_id = 'message-photos'
    and (owner_id = auth.uid()::text or private.can_access_store(((storage.foldername(name))[2])::uuid))
  );

create table public.owner_message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.owner_messages (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index owner_message_replies_msg_idx on public.owner_message_replies (message_id, created_at);
alter table public.owner_message_replies enable row level security;
-- Visible to whoever can see the request (the subquery runs under the caller's RLS).
create policy owner_message_replies_select on public.owner_message_replies for select to authenticated
  using (exists (select 1 from public.owner_messages m where m.id = message_id));
revoke all on public.owner_message_replies from anon;

-- ★ Still needed: anyone at the store, open requests only, once an hour per request.
create or replace function public.bump_request(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.owner_messages;
begin
  select * into m from public.owner_messages where id = p_message;
  if m.id is null or not private.can_access_store(m.store_id) then raise exception 'Request not found'; end if;
  if m.done_at is not null then raise exception 'This one is already done'; end if;
  if m.last_bumped_at > now() - interval '1 hour' then raise exception 'Already bumped in the last hour'; end if;
  update public.owner_messages
     set bumps = bumps + 1, last_bumped_at = now(), last_bumped_by = auth.uid()
   where id = p_message;
end $$;

-- Owner/manager: Done (or reopen).
create or replace function public.set_request_done(p_message uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid;
begin
  select store_id into v_store from public.owner_messages where id = p_message;
  if v_store is null or not private.can_manage_store(v_store) then raise exception 'Request not found'; end if;
  update public.owner_messages
     set done_at = case when p_done then coalesce(done_at, now()) end,
         done_by = case when p_done then coalesce(done_by, auth.uid()) end,
         seen_at = coalesce(seen_at, now()), seen_by = coalesce(seen_by, auth.uid())
   where id = p_message;
end $$;

-- Owner/manager: reply on a request ("ordered, comes Tuesday"). Replying also counts as Got it.
create or replace function public.reply_to_request(p_message uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid;
begin
  select store_id into v_store from public.owner_messages where id = p_message;
  if v_store is null or not private.can_manage_store(v_store) then raise exception 'Request not found'; end if;
  insert into public.owner_message_replies (message_id, author_id, body) values (p_message, auth.uid(), trim(p_body));
  update public.owner_messages set seen_at = now(), seen_by = auth.uid() where id = p_message;
end $$;

-- Got it after a bump should count again: re-stamp seen time.
create or replace function public.mark_message_seen(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid;
begin
  select store_id into v_store from public.owner_messages where id = p_message;
  if v_store is null or not private.can_manage_store(v_store) then raise exception 'Message not found'; end if;
  update public.owner_messages set seen_at = now(), seen_by = auth.uid() where id = p_message;
end $$;

revoke all on function public.bump_request(uuid), public.set_request_done(uuid, boolean), public.reply_to_request(uuid, text) from public, anon;
grant execute on function public.bump_request(uuid), public.set_request_done(uuid, boolean), public.reply_to_request(uuid, text) to authenticated;
