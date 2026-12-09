-- "Store hasn't opened" notice: per store opening time and how long to wait before telling
-- the owner. Off by default (null). Never names a person.
alter table public.stores
  add column if not exists opens_at time,
  add column if not exists open_alert_minutes int check (open_alert_minutes in (30, 60, 120, 180));
