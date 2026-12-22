-- Keep explicit edition deletion atomic with revision checks, backup and audit.
-- Restoring an older snapshot must not purge independently stored applications.
create or replace function public.delete_gaubretrail_edition(
  expected_revision bigint, next_payload jsonb, change_actor jsonb,
  change_action text, change_details jsonb, review_application jsonb default null
) returns bigint language plpgsql set search_path = public as $$
declare
  previous_payload jsonb;
  removed_id text;
  new_revision bigint;
begin
  select payload into previous_payload from gaubretrail_state where id = 1 for update;
  new_revision := commit_gaubretrail_state(expected_revision, next_payload, change_actor,
    change_action, change_details, review_application);
  for removed_id in
    select value->>'id' from jsonb_array_elements(previous_payload->'editions')
    except
    select value->>'id' from jsonb_array_elements(next_payload->'editions')
  loop
    delete from gaubretrail_applications where edition_id = removed_id;
    -- Volunteer positions are removed by the token foreign key.
    delete from gaubretrail_volunteer_links where edition_id = removed_id;
  end loop;
  return new_revision;
end; $$;

revoke all on function public.delete_gaubretrail_edition(bigint,jsonb,jsonb,text,jsonb,jsonb) from public;
grant execute on function public.delete_gaubretrail_edition(bigint,jsonb,jsonb,text,jsonb,jsonb) to service_role;

-- A form can be submitted while the organizer closes or deletes its edition.
create or replace function public.check_gaubretrail_application_edition()
returns trigger language plpgsql set search_path = public as $$
declare
  snapshot jsonb;
begin
  select payload into snapshot from gaubretrail_state where id = 1 for share;
  if not exists (
    select 1 from jsonb_array_elements(snapshot->'editions')
    where value->>'id' = new.edition_id and coalesce(value->>'registration', 'open') = 'open'
  ) then
    raise exception 'Edition unavailable' using errcode = 'P0001';
  end if;
  return new;
end; $$;

revoke all on function public.check_gaubretrail_application_edition() from public;
drop trigger if exists check_application_edition on public.gaubretrail_applications;
create trigger check_application_edition before insert on public.gaubretrail_applications
for each row execute function public.check_gaubretrail_application_edition();
