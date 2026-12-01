-- Build the document snapshot from the canonical event ledger, with a safe
-- fallback to the submission JSON for records created before the ledger
-- trigger was installed. No coordinates are invented.
create or replace function public.populate_rto_geolocation_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
declare origin jsonb; arrival jsonb; finish jsonb; started timestamptz;
begin
  select jsonb_build_object('latitude', latitude, 'longitude', longitude, 'accuracy', accuracy_m, 'capturedAt', captured_at), captured_at into origin, started
    from public.service_order_location_events where service_order_id = new.service_order_id and event_type = 'TRAVEL_STARTED' and capture_status = 'CAPTURED' order by received_at limit 1;
  select jsonb_build_object('latitude', latitude, 'longitude', longitude, 'accuracy', accuracy_m, 'capturedAt', captured_at) into arrival
    from public.service_order_location_events where service_order_id = new.service_order_id and event_type = 'CHECK_IN' and capture_status = 'CAPTURED' order by received_at desc limit 1;
  select jsonb_build_object('latitude', latitude, 'longitude', longitude, 'accuracy', accuracy_m, 'capturedAt', captured_at) into finish
    from public.service_order_location_events where service_order_id = new.service_order_id and event_type = 'CHECK_OUT' and capture_status = 'CAPTURED' order by received_at desc limit 1;
  if arrival is null or finish is null then
    select checked_in_location, checked_out_location into arrival, finish from public.service_order_partner_submissions where id = (select submission_id from public.field_service_review_queue where service_order_id = new.service_order_id order by created_at desc limit 1);
  end if;
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('travel_started_at', started, 'check_in_location', arrival, 'check_out_location', finish));
  return new;
end; $$;
drop trigger if exists populate_rto_geolocation_snapshot on public.field_service_rto_reports;
create trigger populate_rto_geolocation_snapshot before insert on public.field_service_rto_reports
for each row execute function public.populate_rto_geolocation_snapshot();
