-- The date we last asked GP Turbochargers for a turbo for this booking, so they
-- are emailed once per booking (and again only if the date changes).
alter table bookings add column if not exists turbo_requested_date text;
