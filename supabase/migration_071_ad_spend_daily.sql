-- Workshop Hub — daily advertising spend (Meta), shown on the Forecast tab
-- against the orders taken each day. One row per day per platform.
create table if not exists ad_spend_daily (
  spend_date date not null,
  platform text not null default 'meta',
  spend numeric not null default 0,
  clicks integer,
  impressions integer,
  updated_at timestamptz not null default now(),
  primary key (spend_date, platform)
);
alter table ad_spend_daily enable row level security;
create policy "anon full access" on ad_spend_daily for all using (true) with check (true);
