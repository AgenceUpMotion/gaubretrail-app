-- Apply after the existing migrations. Existing state and contacts are preserved.
alter table public.gaubretrail_sessions add column if not exists user_id text not null default 'primary';
create table if not exists public.gaubretrail_applications (
  id uuid primary key, email text not null, edition_id text not null,
  status text not null check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(), payload jsonb not null
);
create unique index if not exists gaubretrail_pending_application on public.gaubretrail_applications(email,edition_id) where status='pending';
create table if not exists public.gaubretrail_request_limits (id_key text primary key, attempts integer not null, expires bigint not null);
create table if not exists public.gaubretrail_users (
  id uuid primary key, username text not null, name text not null,
  role text not null check(role in ('admin','organizer')), active boolean not null,
  password_hash text not null, version integer not null
);
create unique index if not exists gaubretrail_username on public.gaubretrail_users(lower(username));
create table if not exists public.gaubretrail_backups (id text primary key, revision bigint not null, created_at timestamptz not null default now(), payload jsonb not null);
create table if not exists public.gaubretrail_audit (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), actor jsonb not null, action text not null, details jsonb not null);
alter table public.gaubretrail_applications enable row level security;
alter table public.gaubretrail_request_limits enable row level security;
alter table public.gaubretrail_users enable row level security;
alter table public.gaubretrail_backups enable row level security;
alter table public.gaubretrail_audit enable row level security;
revoke all on public.gaubretrail_applications, public.gaubretrail_request_limits, public.gaubretrail_users, public.gaubretrail_backups, public.gaubretrail_audit from anon,authenticated;
grant all on public.gaubretrail_applications, public.gaubretrail_request_limits, public.gaubretrail_users, public.gaubretrail_backups, public.gaubretrail_audit to service_role;

create or replace function public.consume_gaubretrail_request_limit(limit_key text,max_attempts integer,duration_ms bigint)
returns boolean language plpgsql set search_path=public as $$
declare
  current_attempts integer;
  stamp bigint := floor(extract(epoch from now())*1000)::bigint;
begin
  delete from gaubretrail_request_limits where expires<=stamp;
  insert into gaubretrail_request_limits values(limit_key,1,stamp+duration_ms)
    on conflict(id_key) do update set attempts=gaubretrail_request_limits.attempts+1
    returning attempts into current_attempts;
  return current_attempts<=max_attempts;
end; $$;

create or replace function public.submit_gaubretrail_application(application jsonb)
returns void language plpgsql set search_path=public as $$
begin
  perform pg_advisory_xact_lock(711091126);
  if (select count(*) from gaubretrail_applications where status='pending')>=2000 then
    raise exception 'Too many pending applications' using errcode='P0003';
  end if;
  insert into gaubretrail_applications(id,email,edition_id,status,payload)
    values((application->>'id')::uuid,application->>'email',application->>'editionId','pending',application)
    on conflict do nothing;
  delete from gaubretrail_applications where status<>'pending' and created_at<now()-interval '90 days';
end; $$;

create or replace function public.commit_gaubretrail_state(expected_revision bigint,next_payload jsonb,change_actor jsonb,change_action text,change_details jsonb,review_application jsonb default null)
returns bigint language plpgsql set search_path=public as $$
declare
  previous public.gaubretrail_state%rowtype;
  new_revision bigint;
begin
  select * into previous from gaubretrail_state where id=1 for update;
  if not found or previous.revision<>expected_revision then raise exception 'Revision conflict' using errcode='P0001'; end if;
  if review_application is not null then
    update gaubretrail_applications set status=review_application->>'status',payload=review_application
      where id=(review_application->>'id')::uuid and status='pending';
    if not found then raise exception 'Application already reviewed' using errcode='P0001'; end if;
  end if;
  insert into gaubretrail_backups(id,revision,payload) values('revision:'||previous.revision,previous.revision,previous.payload) on conflict do nothing;
  insert into gaubretrail_backups(id,revision,payload) values('day:'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),previous.revision,previous.payload) on conflict do nothing;
  delete from gaubretrail_backups where id like 'revision:%' and id not in(select id from gaubretrail_backups where id like 'revision:%' order by revision desc limit 100);
  delete from gaubretrail_backups where id like 'day:%' and id not in(select id from gaubretrail_backups where id like 'day:%' order by id desc limit 30);
  new_revision := save_gaubretrail_state(expected_revision,next_payload);
  insert into gaubretrail_audit(actor,action,details) values(change_actor,change_action,change_details);
  delete from gaubretrail_audit where id not in(select id from gaubretrail_audit order by created_at desc limit 1000);
  return new_revision;
end; $$;

create or replace function public.save_gaubretrail_user(account jsonb,change_actor jsonb)
returns integer language plpgsql set search_path=public as $$
declare
  current_version integer;
  next_version integer;
begin
  select version into current_version from gaubretrail_users where id=(account->>'id')::uuid for update;
  if found and current_version is distinct from (account->>'version')::integer then raise exception 'User changed' using errcode='P0001'; end if;
  next_version:=coalesce(current_version,0)+1;
  insert into gaubretrail_users values((account->>'id')::uuid,account->>'username',account->>'name',account->>'role',(account->>'active')::boolean,account->>'passwordHash',next_version)
    on conflict(id) do update set username=excluded.username,name=excluded.name,role=excluded.role,active=excluded.active,password_hash=excluded.password_hash,version=excluded.version;
  delete from gaubretrail_sessions where user_id=account->>'id';
  insert into gaubretrail_audit(actor,action,details) values(change_actor,'user.updated',jsonb_build_array(jsonb_build_object('id',account->>'id','label',account->>'name')));
  return next_version;
end; $$;

revoke all on function public.consume_gaubretrail_request_limit(text,integer,bigint), public.submit_gaubretrail_application(jsonb), public.commit_gaubretrail_state(bigint,jsonb,jsonb,text,jsonb,jsonb), public.save_gaubretrail_user(jsonb,jsonb) from public;
grant execute on function public.consume_gaubretrail_request_limit(text,integer,bigint), public.submit_gaubretrail_application(jsonb), public.commit_gaubretrail_state(bigint,jsonb,jsonb,text,jsonb,jsonb), public.save_gaubretrail_user(jsonb,jsonb) to service_role;

-- A single SQL statement gives all parts of an archive the same MVCC snapshot.
create or replace function public.export_gaubretrail_archive()
returns jsonb language sql stable set search_path=public as $$
  select jsonb_build_object(
    'revision', state.revision, 'state', state.payload,
    'applications', coalesce((select jsonb_agg(application.payload) from gaubretrail_applications application),'[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id',account.id,'username',account.username,'name',account.name,'role',account.role,'active',account.active,'passwordHash',account.password_hash,'version',account.version)) from gaubretrail_users account),'[]'::jsonb)
  ) from gaubretrail_state state where state.id=1;
$$;
revoke all on function public.export_gaubretrail_archive() from public;
grant execute on function public.export_gaubretrail_archive() to service_role;
