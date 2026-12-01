-- Reconstruct the RTO timeline from persisted operational events. This keeps
-- accepted/service-start/validation/closure timestamps distinct from planned
-- scheduling fields and makes the PDF consume the official event history.
create or replace function public.enrich_rto_operational_timeline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
  enriched jsonb;
begin
  select * into order_record from public.service_orders where id = new.service_order_id;
  select * into ticket_record from public.tickets where id = order_record.ticket_id;
  select * into metric from public.service_order_travel_metrics where service_order_id = order_record.id;
  select * into submission from public.service_order_partner_submissions where id = (
    select submission_id from public.field_service_review_queue where service_order_id = order_record.id order by created_at desc limit 1
  );
  select min(created_at) into accepted from public.service_order_events where service_order_id = order_record.id and event_type in ('ACCEPTED','DISPATCHED');
  select min(created_at) into service_started from public.service_order_events where service_order_id = order_record.id and event_type = 'SERVICE_STARTED';
  select captured_at into travel_started from public.service_order_location_events where service_order_id = order_record.id and event_type = 'TRAVEL_STARTED' order by received_at limit 1;
  select captured_at into check_in from public.service_order_location_events where service_order_id = order_record.id and event_type = 'CHECK_IN' order by received_at desc limit 1;
  select captured_at into check_out from public.service_order_location_events where service_order_id = order_record.id and event_type = 'CHECK_OUT' order by received_at desc limit 1;
  select created_at into queue_created from public.field_service_review_queue where service_order_id = order_record.id order by created_at desc limit 1;
  check_in := coalesce(check_in, order_record.checked_in_at, submission.checked_in_at);
  check_out := coalesce(check_out, order_record.checked_out_at, submission.checked_out_at);
  service_started := coalesce(service_started, check_in);
  enriched := new.snapshot || jsonb_build_object(
    'ticket_opened_at', ticket_record.created_at,
    'ticket_closed_at', ticket_record.closed_at,
    'accepted_at', accepted,
    'travel_started_at', travel_started,
    'checked_in_at', check_in,
    'service_started_at', service_started,
    'checked_out_at', check_out,
    'validation_submitted_at', queue_created,
    'travel_duration_seconds', case when travel_started is not null and check_in is not null then greatest(0, extract(epoch from check_in - travel_started)::integer) else null end,
    'service_duration_seconds', case when service_started is not null and check_out is not null then greatest(0, extract(epoch from check_out - service_started)::integer) else null end,
    'distance_one_way_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then metric.road_distance_m / 1000.0 else null end,
    'estimated_return_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then metric.road_distance_m / 1000.0 else null end,
    'estimated_total_km', case when metric.status = 'CALCULATED' and metric.distance_method = 'ROAD_ROUTE_ESTIMATE' then metric.road_distance_m / 500.0 else null end,
    'travel_calculation_status', coalesce(metric.status, 'PENDING'),
    'distance_method', coalesce(metric.distance_method, 'PENDING_ROAD_ROUTE')
  );
  if enriched is distinct from new.snapshot then
    update public.field_service_rto_reports set snapshot = enriched where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists enrich_rto_operational_timeline on public.field_service_rto_reports;
create trigger enrich_rto_operational_timeline after insert or update of snapshot on public.field_service_rto_reports
for each row execute function public.enrich_rto_operational_timeline();
