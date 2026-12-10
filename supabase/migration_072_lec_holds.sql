-- Kits already on the shelf: hold back the next N matching bookings from the
-- emails to Lymm Engine Components (Saturday list + per-job "kit needed").
create table if not exists public.lec_holds (
  key text primary key,
  label text not null,
  pattern text not null,          -- case-insensitive regex tested against the job type name(s)
  remaining integer not null default 0
);
create table if not exists public.lec_held_bookings (
  booking_id text primary key,
  hold_key text not null,
  held_at timestamptz not null default now()
);
alter table public.lec_holds enable row level security;
alter table public.lec_held_bookings enable row level security;

insert into public.lec_holds (key, label, pattern, remaining) values
  ('ecoboost_wet_belt', 'Ford 1.0 EcoBoost wet belt kit', 'ecoboost.*wet belt', 4),
  ('nissan_digt', 'Nissan 1.2 DIG-T chain kit', 'nissan.*dig-?t', 2),
  ('puretech', '1.2 PureTech wet belt kit', 'pure ?tech', 2)
on conflict (key) do nothing;
