-- Who worked on each job and for how long: [{"name":"Ervin","hours":4}, ...].
-- Profitability shares the month's technician basic pay over these hours.
alter table bookings add column if not exists tech_hours jsonb;
