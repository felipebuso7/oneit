-- A Haversine value is diagnostic only. It must not be presented as a road
-- route or become eligible for billing while no routing provider has run.
create or replace function public.refresh_service_order_travel_metrics()
returns trigger language plpgsql security definer set search_path=public as $$
declare start_event public.service_order_location_events%rowtype; arrival_event public.service_order_location_events%rowtype; distance numeric;
begin
  if new.event_type <> 'CHECK_IN' then return new; end if;
  select * into start_event from public.service_order_location_events where service_order_id=new.service_order_id and event_type='TRAVEL_STARTED' order by received_at desc limit 1;
  select * into arrival_event from public.service_order_location_events where service_order_id=new.service_order_id and event_type='CHECK_IN' order by received_at desc limit 1;
  if start_event.captured_at is not null and arrival_event.captured_at is not null then
    distance := 6371008.8 * 2 * asin(sqrt(power(sin(radians((arrival_event.latitude-start_event.latitude)/2)),2)+cos(radians(start_event.latitude))*cos(radians(arrival_event.latitude))*power(sin(radians((arrival_event.longitude-start_event.longitude)/2)),2)));
    insert into public.service_order_travel_metrics(service_order_id,organization_id,travel_started_at,checked_in_at,duration_seconds,straight_line_distance_m,distance_method,status,calculated_at)
    values(new.service_order_id,new.organization_id,start_event.captured_at,arrival_event.captured_at,greatest(0,extract(epoch from arrival_event.captured_at-start_event.captured_at)::integer),round(distance)::integer,'STRAIGHT_LINE_ESTIMATE','PENDING',null)
    on conflict(service_order_id) do update set travel_started_at=excluded.travel_started_at,checked_in_at=excluded.checked_in_at,duration_seconds=excluded.duration_seconds,straight_line_distance_m=excluded.straight_line_distance_m,distance_method=excluded.distance_method,status=excluded.status,calculated_at=null;
  end if;
  return new;
end; $$;
