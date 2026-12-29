-- Book (standard) hours for the job, next to the real hours in tech_hours.
alter table bookings add column if not exists book_hours numeric;
