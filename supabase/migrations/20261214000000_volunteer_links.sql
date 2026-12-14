-- Limited to the server role. The raw invitation is returned once and never stored.
create table if not exists public.gaubretrail_volunteer_links (
  token_hash text primary key, volunteer_id text not null, edition_id text not null,
  created_at timestamptz not null default now(), expires bigint not null
);
alter table public.gaubretrail_volunteer_links enable row level security;
revoke all on public.gaubretrail_volunteer_links from public, anon, authenticated;
grant all on public.gaubretrail_volunteer_links to service_role;
create or replace function public.manage_gaubretrail_link(person text, edition text, digest_value text, expires_at bigint, change_actor jsonb)
returns void language plpgsql set search_path=public as $$
begin
  delete from gaubretrail_volunteer_links where expires <= floor(extract(epoch from now())*1000);
  if digest_value is null then
    delete from gaubretrail_volunteer_links where volunteer_id=person and edition_id=edition;
  else
    insert into gaubretrail_volunteer_links(token_hash,volunteer_id,edition_id,expires) values(digest_value,person,edition,expires_at);
    delete from gaubretrail_volunteer_links where token_hash in (
      select token_hash from gaubretrail_volunteer_links where volunteer_id=person and edition_id=edition
      order by created_at desc offset 10
    );
  end if;
  insert into gaubretrail_audit(actor,action,details) values(change_actor,case when digest_value is null then 'access.revoked' else 'access.created' end,jsonb_build_array(jsonb_build_object('id',person,'label','Accès bénévole')));
end; $$;
revoke all on function public.manage_gaubretrail_link(text,text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.manage_gaubretrail_link(text,text,text,bigint,jsonb) to service_role;
