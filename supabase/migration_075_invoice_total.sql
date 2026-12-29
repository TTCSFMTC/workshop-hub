-- What the booking's Zoho invoice says NOW. job_value stays as the quoted
-- price; income figures use invoice_total once it's been read back from Zoho.
alter table bookings add column if not exists invoice_total numeric;
alter table bookings add column if not exists invoice_status text;
alter table bookings add column if not exists invoice_synced_at timestamptz;
