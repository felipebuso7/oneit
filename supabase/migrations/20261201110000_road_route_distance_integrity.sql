-- Road distance is calculated only from the persisted TRAVEL_STARTED and CHECK_IN events.
-- Haversine remains diagnostic and is never billable.
create or replace function public.record_partner_road_distance(
  target_token text,
  target_code text,
  target_distance_m integer,
  target_provider text,
  target_profile text default 'driving'
)
returns void language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype;
declare order_record public.service_orders%rowtype;
declare start_event public.service_order_location_events%rowtype;
declare checkin_event public.service_order_location_events%rowtype;
begin
  if target_distance_m is null or target_distance_m < 0 then raise exception 'ROAD_DISTANCE_INVALID'; end if;
  if nullif(trim(target_provider),'') is null or nullif(trim(target_profile),'') is null then raise exception 'ROAD_PROVIDER_INVALID'; end if;
  access_record := public.assert_partner_access(target_token, target_code);
  select * into order_record from public.service_orders where id=access_record.service_order_id for update;
  select * into start_event from public.service_order_location_events where service_order_id=order_record.id and partner_access_id=access_record.id and event_type='TRAVEL_STARTED' and capture_status='CAPTURED' order by received_at desc limit 1;
  select * into checkin_event from public.service_order_location_events where service_order_id=order_record.id and partner_access_id=access_record.id and event_type='CHECK_IN' and capture_status='CAPTURED' order by received_at desc limit 1;
  if start_event.id is null or checkin_event.id is null then raise exception 'ROAD_ROUTE_EVENTS_REQUIRED'; end if;
  insert into public.service_order_travel_metrics(service_order_id,organization_id,travel_started_at,checked_in_at,duration_seconds,straight_line_distance_m,road_distance_m,distance_method,status,calculated_at)
  select order_record.id,order_record.organization_id,start_event.captured_at,checkin_event.captured_at,greatest(0,extract(epoch from checkin_event.captured_at-start_event.captured_at)::integer),m.straight_line_distance_m,target_distance_m,'ROAD_ROUTE_ESTIMATE','CALCULATED',clock_timestamp()
    from public.service_order_travel_metrics m where m.service_order_id=order_record.id
  on conflict(service_order_id) do update set road_distance_m=excluded.road_distance_m,distance_method='ROAD_ROUTE_ESTIMATE',status='CALCULATED',calculated_at=excluded.calculated_at,travel_started_at=excluded.travel_started_at,checked_in_at=excluded.checked_in_at,duration_seconds=excluded.duration_seconds;
  if not found then
    insert into public.service_order_travel_metrics(service_order_id,organization_id,travel_started_at,checked_in_at,duration_seconds,road_distance_m,distance_method,status,calculated_at)
    values(order_record.id,order_record.organization_id,start_event.captured_at,checkin_event.captured_at,greatest(0,extract(epoch from checkin_event.captured_at-start_event.captured_at)::integer),target_distance_m,'ROAD_ROUTE_ESTIMATE','CALCULATED',clock_timestamp());
  end if;
end; $$;
revoke all on function public.record_partner_road_distance(text,text,integer,text,text) from public;
grant execute on function public.record_partner_road_distance(text,text,integer,text,text) to anon;

create or replace function public.get_partner_route_points(target_token text,target_code text)
returns table(service_order_id uuid,origin_latitude numeric,origin_longitude numeric,destination_latitude numeric,destination_longitude numeric)
language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype;
begin
  access_record := public.assert_partner_access(target_token,target_code);
  return query select access_record.service_order_id,start.latitude,start.longitude,arrival.latitude,arrival.longitude
    from public.service_order_location_events start
    join public.service_order_location_events arrival on arrival.service_order_id=start.service_order_id and arrival.partner_access_id=start.partner_access_id and arrival.event_type='CHECK_IN' and arrival.capture_status='CAPTURED'
   where start.service_order_id=access_record.service_order_id and start.partner_access_id=access_record.id and start.event_type='TRAVEL_STARTED' and start.capture_status='CAPTURED'
   order by start.received_at desc, arrival.received_at desc limit 1;
end; $$;
revoke all on function public.get_partner_route_points(text,text) from public;
grant execute on function public.get_partner_route_points(text,text) to anon;

-- RTO snapshots consume the confirmed road distance only. Pending calculations remain null.
create or replace function public.generate_field_service_rto(target_queue_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare item public.field_service_review_queue%rowtype; order_record public.service_orders%rowtype; submission_record public.service_order_partner_submissions%rowtype; report_id uuid; snapshot_value jsonb; next_version integer; metric public.service_order_travel_metrics%rowtype;
begin
  select * into item from public.field_service_review_queue where id=target_queue_id for update;
  if item.id is null or item.status <> 'APPROVED' then raise exception 'RTO_REVIEW_REQUIRED'; end if;
  if not public.has_organization_role(item.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) or not exists(select 1 from public.user_profiles where id=auth.uid() and active) then raise exception 'RTO_NOT_AUTHORIZED'; end if;
  select * into order_record from public.service_orders where id=item.service_order_id;
  select * into submission_record from public.service_order_partner_submissions where id=item.submission_id;
  select * into metric from public.service_order_travel_metrics where service_order_id=order_record.id;
  if order_record.id is null or submission_record.id is null then raise exception 'RTO_DATA_INCOMPLETE'; end if;
  select coalesce(max(report_version),0)+1 into next_version from public.field_service_rto_reports where service_order_id=order_record.id;
  snapshot_value := jsonb_build_object('service_order_id',order_record.id,'ticket_id',order_record.ticket_id,'order_number',order_record.order_number,'status',order_record.status,'ticket_number',(select t.ticket_number from public.tickets t where t.id=order_record.ticket_id),'title',(select t.title from public.tickets t where t.id=order_record.ticket_id),'customer_name',(select c.name from public.customers c join public.tickets t on t.customer_id=c.id where t.id=order_record.ticket_id),'location_name',(select l.name from public.customer_locations l where l.id=order_record.location_id),'location_address',(select nullif(trim(concat_ws(', ',l.street,l.street_number,l.complement,l.district,l.city,l.state_code,l.postal_code)),'') from public.customer_locations l where l.id=order_record.location_id),'technician_name',(select tech.full_name from public.technicians tech where tech.id=order_record.technician_id),'scheduled_at',order_record.scheduled_at,'checked_in_at',order_record.checked_in_at,'checked_out_at',order_record.checked_out_at,'travel_started_at',(select captured_at from public.service_order_location_events where service_order_id=order_record.id and event_type='TRAVEL_STARTED' order by received_at limit 1),'check_in_location',submission_record.checked_in_location,'check_out_location',submission_record.checked_out_location,'distance_one_way_km',case when metric.status='CALCULATED' and metric.distance_method='ROAD_ROUTE_ESTIMATE' then metric.road_distance_m/1000.0 else null end,'estimated_return_km',case when metric.status='CALCULATED' and metric.distance_method='ROAD_ROUTE_ESTIMATE' then metric.road_distance_m/1000.0 else null end,'estimated_total_km',case when metric.status='CALCULATED' and metric.distance_method='ROAD_ROUTE_ESTIMATE' then metric.road_distance_m/500.0 else null end,'travel_calculation_status',coalesce(metric.status,'PENDING'),'straight_line_distance_m',metric.straight_line_distance_m,'distance_method',coalesce(metric.distance_method,'PENDING_ROAD_ROUTE'),'travel_duration_seconds',metric.duration_seconds,'execution_report',submission_record.execution_report,'customer_signature_name',submission_record.customer_signature_name,'customer_signature_data_url',submission_record.customer_signature_data_url,'evidence',coalesce(submission_record.evidence,'[]'::jsonb),'lpu_lines',coalesce((select jsonb_agg(jsonb_build_object('code',lpu_code,'description',description,'unit',unit,'quantity',quantity,'unit_price',unit_price,'total',round(quantity*unit_price,2)) order by created_at) from public.field_service_order_lpu_lines where service_order_id=order_record.id),'[]'::jsonb));
  insert into public.field_service_rto_reports(organization_id,service_order_id,ticket_id,report_version,snapshot,generated_by) values(item.organization_id,order_record.id,order_record.ticket_id,next_version,snapshot_value,auth.uid()) on conflict(service_order_id) do update set report_version=excluded.report_version,snapshot=excluded.snapshot,generated_by=excluded.generated_by,generated_at=clock_timestamp() returning id into report_id;
  return report_id;
end; $$;
revoke all on function public.generate_field_service_rto(uuid) from public;
grant execute on function public.generate_field_service_rto(uuid) to authenticated;
