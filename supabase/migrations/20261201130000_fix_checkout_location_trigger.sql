-- Ensure checkout receives its own location event after check-in is already present.
-- The previous trigger preferred checked_in_at whenever both timestamps existed,
-- so an UPDATE that finalized the submission could never persist CHECK_OUT.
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
  select * into access_record
    from public.service_order_partner_accesses
   where id = new.partner_access_id;
  if access_record.id is null then return new; end if;

  -- On update, detect the newly written checkout timestamp first. This keeps
  -- CHECK_IN and CHECK_OUT independent even after the submission has both.
  if new.checked_out_at is not null
     and (tg_op = 'INSERT' or old.checked_out_at is distinct from new.checked_out_at) then
    loc := coalesce(new.checked_out_location, '{}'::jsonb);
    kind := 'CHECK_OUT';
  elsif new.checked_in_at is not null
     and (tg_op = 'INSERT' or old.checked_in_at is distinct from new.checked_in_at) then
    loc := coalesce(new.checked_in_location, '{}'::jsonb);
    kind := 'CHECK_IN';
  else
    return new;
  end if;

  lat_text := loc->>'latitude';
  lon_text := loc->>'longitude';
  accuracy_text := loc->>'accuracy';
  captured := lat_text ~ '^-?(90(\\.0+)?|[0-8]?[0-9](\\.[0-9]+)?)$'
    and lon_text ~ '^-?(180(\\.0+)?|1[0-7][0-9](\\.[0-9]+)?|[0-9]{1,2}(\\.[0-9]+)?)$'
    and accuracy_text ~ '^[0-9]+(\\.[0-9]+)?$';

  insert into public.service_order_location_events(
    organization_id, service_order_id, partner_access_id, event_type,
    captured_at, latitude, longitude, accuracy_m, capture_status, failure_reason
  ) values (
    new.organization_id, access_record.service_order_id, new.partner_access_id, kind,
    case when kind = 'CHECK_OUT' then new.checked_out_at else new.checked_in_at end,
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
