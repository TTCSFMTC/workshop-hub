-- Workshop Hub — labour time (hours) per job type, shown on the calendar's
-- New customers in view; a full workshop day = 9 hrs. NULL = not set yet.
alter table job_types add column if not exists labour_hours numeric;
