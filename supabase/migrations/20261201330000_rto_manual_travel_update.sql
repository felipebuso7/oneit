-- Preserve manager-confirmed travel values when an existing RTO snapshot is
-- regenerated. Previously enrichment only ran on INSERT, so ON CONFLICT UPDATE
-- could leave the PDF snapshot with null distances.
create or replace function public.normalize_rto_pending_distance()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if coalesce(new.snapshot->>'travel_calculation_status','') not in ('CALCULATED','MANUALLY_CONFIRMED')
     or (new.snapshot->>'distance_one_way_km') is null
     or (new.snapshot->>'estimated_return_km') is null
     or (new.snapshot->>'estimated_total_km') is null then
    new.snapshot := jsonb_set(
      jsonb_set(new.snapshot, '{distance_method}', '"PENDING_ROAD_ROUTE"'::jsonb, true),
      '{travel_calculation_status}', '"PENDING"'::jsonb, true
    );
    new.snapshot := new.snapshot - 'distance_one_way_km' - 'estimated_return_km' - 'estimated_total_km';
  end if;
  return new;
end;
$$;

create or replace function public.enrich_field_service_rto_snapshot()
returns trigger language plpgsql security definer set search_path=public as $$
declare travel public.service_order_travel_reviews%rowtype; origin_event public.service_order_location_events%rowtype; arrival_event public.service_order_location_events%rowtype;
begin
  select * into travel from public.service_order_travel_reviews where service_order_id = new.service_order_id;
  if travel.service_order_id is null or nullif(trim(travel.origin_address), '') is null or nullif(trim(travel.destination_address), '') is null or travel.one_way_km is null or travel.route_status not in ('CALCULATED','MANUALLY_CONFIRMED') then raise exception 'RTO_TRAVEL_REVIEW_REQUIRED'; end if;
  select * into origin_event from public.service_order_location_events where service_order_id = new.service_order_id and event_type='TRAVEL_STARTED' order by received_at limit 1;
  select * into arrival_event from public.service_order_location_events where service_order_id = new.service_order_id and event_type='CHECK_IN' order by received_at desc limit 1;
  new.snapshot := jsonb_set(new.snapshot, '{travel_started_at}', to_jsonb(coalesce(travel.travel_started_at, origin_event.captured_at)), true);
  new.snapshot := jsonb_set(new.snapshot, '{checked_in_at}', to_jsonb(coalesce(travel.checked_in_at, arrival_event.captured_at)), true);
  new.snapshot := jsonb_set(new.snapshot, '{distance_one_way_km}', to_jsonb(travel.one_way_km), true);
  new.snapshot := jsonb_set(new.snapshot, '{estimated_return_km}', to_jsonb(travel.return_km), true);
  new.snapshot := jsonb_set(new.snapshot, '{estimated_total_km}', to_jsonb(travel.total_km), true);
  new.snapshot := jsonb_set(new.snapshot, '{distance_method}', to_jsonb(travel.route_source), true);
  new.snapshot := jsonb_set(new.snapshot, '{travel_calculation_status}', to_jsonb(travel.route_status), true);
  new.snapshot := jsonb_set(new.snapshot, '{travel_location}', coalesce((select jsonb_build_object('latitude',latitude,'longitude',longitude,'accuracy',accuracy_m,'capturedAt',captured_at,'address',travel.origin_address) from public.service_order_location_events where id=travel.origin_event_id), jsonb_build_object('address',travel.origin_address)), true);
  new.snapshot := jsonb_set(new.snapshot, '{check_in_location}', coalesce((select jsonb_build_object('latitude',latitude,'longitude',longitude,'accuracy',accuracy_m,'capturedAt',captured_at,'address',travel.destination_address) from public.service_order_location_events where id=travel.destination_event_id), jsonb_build_object('address',travel.destination_address)), true);
  return new;
end;
$$;

drop trigger if exists field_service_rto_travel_snapshot_guard on public.field_service_rto_reports;
create trigger field_service_rto_travel_snapshot_guard
before insert or update of snapshot on public.field_service_rto_reports
for each row execute function public.enrich_field_service_rto_snapshot();
