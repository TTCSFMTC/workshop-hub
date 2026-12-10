-- Invoice + diagnostic findings emailed to the customer (the SEND button next to IN/DONE/COMP).
alter table bookings add column if not exists findings_sent_at timestamptz;
alter table bookings add column if not exists findings_sent_text text;
alter table bookings add column if not exists findings_sent_to text;
