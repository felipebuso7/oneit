-- A geodesic value is diagnostic only. Never expose it as the operational
-- distance method in an RTO while no road provider has confirmed a route.
create or replace function public.normalize_rto_pending_distance()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if coalesce(new.snapshot->>'distance_method','') <> 'ROAD_ROUTE_ESTIMATE'
     or coalesce(new.snapshot->>'travel_calculation_status','') <> 'CALCULATED' then
    new.snapshot := jsonb_set(
      jsonb_set(new.snapshot, '{distance_method}', '"PENDING_ROAD_ROUTE"'::jsonb, true),
      '{travel_calculation_status}', '"PENDING"'::jsonb, true
    );
    new.snapshot := new.snapshot - 'distance_one_way_km' - 'estimated_return_km' - 'estimated_total_km';
  end if;
  return new;
end;
$$;
drop trigger if exists normalize_rto_pending_distance on public.field_service_rto_reports;
create trigger normalize_rto_pending_distance before insert or update of snapshot on public.field_service_rto_reports
for each row execute function public.normalize_rto_pending_distance();
update public.field_service_rto_reports
set snapshot = snapshot || jsonb_build_object('distance_method','PENDING_ROAD_ROUTE','travel_calculation_status','PENDING')
where coalesce(snapshot->>'distance_method','') = 'STRAIGHT_LINE_ESTIMATE';
