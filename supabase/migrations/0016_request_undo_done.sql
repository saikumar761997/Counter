-- Sai, 2026-12-10: cashiers can take back a mistake and close a request that's finished.
-- 1. Delete my own request while it's open and nobody has replied (Undo right after Send).
-- 2. Anyone at the store can mark an open request Done; reopening stays with owner/manager.

-- Whoever closed a request keeps seeing it in their Done list.
alter policy owner_messages_select on public.owner_messages
  using (
    private.auth_active() and (
      author_id = auth.uid()
      or done_by = auth.uid()
      or private.can_manage_store(store_id)
      or (done_at is null and private.can_access_store(store_id))
    )
  );

create or replace function public.delete_my_request(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.owner_messages;
begin
  select * into m from public.owner_messages where id = p_message;
  if m.id is null or m.author_id <> auth.uid() then raise exception 'Request not found'; end if;
  if m.done_at is not null then raise exception 'Already done'; end if;
  if exists (select 1 from public.owner_message_replies r where r.message_id = p_message) then
    raise exception 'The owner already replied';
  end if;
  delete from public.owner_messages where id = p_message;
end $$;

create or replace function public.set_request_done(p_message uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid;
begin
  select store_id into v_store from public.owner_messages where id = p_message;
  if v_store is null or not private.can_access_store(v_store) then raise exception 'Request not found'; end if;
  if not p_done and not private.can_manage_store(v_store) then raise exception 'Only the owner can reopen'; end if;
  if private.can_manage_store(v_store) then
    update public.owner_messages
       set done_at = case when p_done then coalesce(done_at, now()) end,
           done_by = case when p_done then coalesce(done_by, auth.uid()) end,
           seen_at = coalesce(seen_at, now()), seen_by = coalesce(seen_by, auth.uid())
     where id = p_message;
  else
    update public.owner_messages
       set done_at = coalesce(done_at, now()), done_by = coalesce(done_by, auth.uid())
     where id = p_message;
  end if;
end $$;

revoke all on function public.delete_my_request(uuid) from public, anon;
grant execute on function public.delete_my_request(uuid) to authenticated;
