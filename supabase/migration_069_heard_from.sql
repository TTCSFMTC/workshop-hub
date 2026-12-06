-- Workshop Hub — "How did you hear about us?" on bookings and online booking
-- requests, so ad spend can be matched to the bookings it brings in.
alter table bookings add column if not exists heard_from text;
alter table booking_requests add column if not exists heard_from text;
