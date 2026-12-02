-- Workshop Hub — "parts arrived" tick on a booking (shown on the Calendar's
-- "New customers in" view so each car's parts can be ticked off as they land).
alter table bookings add column if not exists parts_arrived boolean not null default false;
