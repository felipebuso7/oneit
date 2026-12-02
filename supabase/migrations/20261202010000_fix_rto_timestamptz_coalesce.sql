-- Keep timeline values typed as timestamptz while enriching the JSON snapshot.
-- JSON text is cast before COALESCE; presentation formatting remains in the PDF.
create or replace function public.enrich_rto_operational_timeline()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  order_record public.service_orders%rowtype;
  ticket_record public.tickets%rowtype;
  metric public.service_order_travel_metrics%rowtype;
  submission public.service_order_partner_submissions%rowtype;
  queue_created timestamptz;
  travel_started timestamptz;
  check_in timestamptz;
  check_out timestamptz;
  accepted timestamptz;
  service_started timestamptz;
  snapshot_accepted timestamptz;
  snapshot_travel_started timestamptz;
  snapshot_checked_in timestamptz;
  snapshot_service_started timestamptz;
  snapshot_checked_out timestamptz;
  snapshot_validation_submitted timestamptz;
  enriched jsonb;
begin
  select * into order_record from public.service_orders where id = new.service_order_id;
  select * into ticket_record from public.tickets where id = order_record.ticket_id;
  select * into metric from public.service_order_travel_metrics where service_order_id = order_record.id;
  select * into submission from public.service_order_partner_submissions where id = (select submission_id from public.field_service_review_queue where service_order_id = order_record.id order by created_at desc limit 1);
  select min(occurred_at) into accepted from public.service_order_events where service_order_id = order_record.id and event_type in ('ACCEPTED','DISPATCHED');
  select min(occurred_at) into service_started from public.service_order_events where service_order_id = order_record.id and event_type = 'SERVICE_STARTED';
  select captured_at into travel_started from public.service_order_location_events where service_order_id = order_record.id and event_type = 'TRAVEL_STARTED' order by received_at limit 1;
  select captured_at into check_in from public.service_order_location_events where service_order_id = order_record.id and event_type = 'CHECK_IN' order by received_at desc limit 1;
  select captured_at into check_out from public.service_order_location_events where service_order_id = order_record.id and event_type = 'CHECK_OUT' order by received_at desc limit 1;
  select created_at into queue_created from public.field_service_review_queue where service_order_id = order_record.id order by created_at desc limit 1;

  snapshot_accepted := nullif(new.snapshot->>'accepted_at', '')::timestamptz;
  snapshot_travel_started := nullif(new.snapshot->>'travel_started_at', '')::timestamptz;
  snapshot_checked_in := nullif(new.snapshot->>'checked_in_at', '')::timestamptz;
  snapshot_service_started := nullif(new.snapshot->>'service_started_at', '')::timestamptz;
  snapshot_checked_out := nullif(new.snapshot->>'checked_out_at', '')::timestamptz;
  snapshot_validation_submitted := nullif(new.snapshot->>'validation_submitted_at', '')::timestamptz;

  check_in := coalesce(check_in, order_record.checked_in_at, submission.checked_in_at);
  check_out := coalesce(check_out, order_record.checked_out_at, submission.checked_out_at);
  service_started := coalesce(service_started, check_in);

  enriched := new.snapshot - 'ticket_closed_at' || jsonb_strip_nulls(jsonb_build_object(
    'ticket_opened_at', ticket_record.created_at,
    'accepted_at', coalesce(snapshot_accepted, accepted),
    'travel_started_at', coalesce(snapshot_travel_started, travel_started),
    'checked_in_at', coalesce(snapshot_checked_in, check_in),
    'service_started_at', coalesce(snapshot_service_started, service_started),
    'checked_out_at', coalesce(snapshot_checked_out, check_out),
    'validation_submitted_at', coalesce(snapshot_validation_submitted, queue_created),
    'travel_duration_seconds', case when coalesce(snapshot_travel_started, travel_started) is not null and coalesce(snapshot_checked_in, check_in) is not null then greatest(0, extract(epoch from (coalesce(snapshot_checked_in, check_in) - coalesce(snapshot_travel_started, travel_started)))::integer) else null end,
    'service_duration_seconds', case when coalesce(snapshot_service_started, service_started) is not null and coalesce(snapshot_checked_out, check_out) is not null then greatest(0, extract(epoch from (coalesce(snapshot_checked_out, check_out) - coalesce(snapshot_service_started, service_started)))::integer) else null end,
    'distance_one_way_km', coalesce(new.snapshot->'distance_one_way_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then to_jsonb(metric.road_distance_m / 1000.0) end),
    'estimated_return_km', coalesce(new.snapshot->'estimated_return_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then to_jsonb(metric.road_distance_m / 1000.0) end),
    'estimated_total_km', coalesce(new.snapshot->'estimated_total_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then to_jsonb(metric.road_distance_m / 500.0) end),
    'travel_calculation_status', coalesce(new.snapshot->>'travel_calculation_status', metric.status, 'PENDING'),
    'distance_method', coalesce(new.snapshot->>'distance_method', metric.distance_method, 'PENDING_ROAD_ROUTE')
  ));
  if enriched is distinct from new.snapshot then update public.field_service_rto_reports set snapshot = enriched where id = new.id; end if;
  return new;
end;
$$;
