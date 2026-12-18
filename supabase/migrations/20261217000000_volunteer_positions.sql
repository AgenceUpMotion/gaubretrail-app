-- Ephemeral last known position only; never included in the application state archive.
create table if not exists public.gaubretrail_volunteer_positions (
  token_hash text primary key references public.gaubretrail_volunteer_links(token_hash) on delete cascade,
  edition_id text not null, expires bigint not null, payload jsonb not null
);
create index if not exists gaubretrail_volunteer_positions_expiry on public.gaubretrail_volunteer_positions(expires);
alter table public.gaubretrail_volunteer_positions enable row level security;
revoke all on public.gaubretrail_volunteer_positions from public, anon, authenticated;
grant all on public.gaubretrail_volunteer_positions to service_role;
-- Expired rows are removed by the server on access; optional database cron for idle periods.
