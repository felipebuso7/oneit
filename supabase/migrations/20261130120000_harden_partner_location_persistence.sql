-- Hotfix P0: location audit triggers must never turn a valid partner event into
-- EVENT_PERSISTENCE_UNAVAILABLE because a nullable JSON field was cast blindly.
-- Core event and status remain transactional; malformed coordinates are stored
-- as UNAVAILABLE and are never invented.
create or replace function public.record_partner_travel_start()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  loc jsonb := coalesce(new.details->'location', '{}'::jsonb);
  access_id uuid;
  lat_text text := loc->>'latitude';
  lon_text text := loc->>'longitude';
  accuracy_text text := loc->>'accuracy';
  captured boolean;
begin
  if new.event_type <> 'TRAVELING' then return new; end if;
  select id into access_id
    from public.service_order_partner_accesses
   where service_order_id = new.service_order_id
   order by created_at desc
   limit 1;
  captured := lat_text ~ '^-?(90(\.0+)?|[0-8]?[0-9](\.[0-9]+)?)$'
    and lon_text ~ '^-?(180(\.0+)?|1[0-7][0-9](\.[0-9]+)?|[0-9]{1,2}(\.[0-9]+)?)$'
    and accuracy_text ~ '^[0-9]+(\.[0-9]+)?$';
  insert into public.service_order_location_events(
    organization_id, service_order_id, partner_access_id, event_type,
    captured_at, latitude, longitude, accuracy_m, capture_status, failure_reason
  ) values (
    new.organization_id, new.service_order_id, access_id, 'TRAVEL_STARTED',
    new.occurred_at,
    case when captured then lat_text::numeric else null end,
    case when captured then lon_text::numeric else null end,
    case when captured then accuracy_text::numeric else null end,
    case when captured then 'CAPTURED' else 'UNAVAILABLE' end,
    case when captured then null else 'INVALID_OR_MISSING_LOCATION' end
  )
  on conflict (service_order_id, partner_access_id, event_type) do update set
    captured_at = excluded.captured_at,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    accuracy_m = excluded.accuracy_m,
    capture_status = excluded.capture_status,
    failure_reason = excluded.failure_reason;
  return new;
end;
$$;

create or replace function public.record_partner_location_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  access_record public.service_order_partner_accesses%rowtype;
  loc jsonb;
  kind text;
  captured boolean;
  lat_text text;
  lon_text text;
  accuracy_text text;
begin
  select * into access_record from public.service_order_partner_accesses where id = new.partner_access_id;
  if access_record.id is null then return new; end if;
  if new.checked_in_at is not null then
    loc := coalesce(new.checked_in_location, '{}'::jsonb); kind := 'CHECK_IN';
  elsif new.checked_out_at is not null then
    loc := coalesce(new.checked_out_location, '{}'::jsonb); kind := 'CHECK_OUT';
  else
    return new;
  end if;
  lat_text := loc->>'latitude'; lon_text := loc->>'longitude'; accuracy_text := loc->>'accuracy';
  captured := lat_text ~ '^-?(90(\.0+)?|[0-8]?[0-9](\.[0-9]+)?)$'
    and lon_text ~ '^-?(180(\.0+)?|1[0-7][0-9](\.[0-9]+)?|[0-9]{1,2}(\.[0-9]+)?)$'
    and accuracy_text ~ '^[0-9]+(\.[0-9]+)?$';
  insert into public.service_order_location_events(
    organization_id, service_order_id, partner_access_id, event_type,
    captured_at, latitude, longitude, accuracy_m, capture_status, failure_reason
  ) values (
    new.organization_id, access_record.service_order_id, new.partner_access_id, kind,
    coalesce(new.checked_in_at, new.checked_out_at),
    case when captured then lat_text::numeric else null end,
    case when captured then lon_text::numeric else null end,
    case when captured then accuracy_text::numeric else null end,
    case when captured then 'CAPTURED' else 'UNAVAILABLE' end,
    case when captured then null else 'INVALID_OR_MISSING_LOCATION' end
  )
  on conflict (service_order_id, partner_access_id, event_type) do update set
    captured_at = excluded.captured_at,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    accuracy_m = excluded.accuracy_m,
    capture_status = excluded.capture_status,
    failure_reason = excluded.failure_reason;
  return new;
end;
$$;
