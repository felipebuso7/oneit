-- Overlapping visits are valid planning records. Keep the unique OS/visit
-- safeguards, but never reject a different OS because a technician is busy.
create or replace function public.dispatch_ticket_to_field(
  target_ticket_id uuid, target_technician_id uuid, target_location_id uuid,
  target_planned_start_at timestamptz, target_planned_end_at timestamptz,
  target_local_contact_name text default null, target_local_contact_phone text default null
) returns table(service_order_id uuid, order_number text, route_stop_id uuid)
language plpgsql security definer set search_path=public as $$
declare ticket_record public.tickets%rowtype; existing_order public.service_orders%rowtype;
  created_route_id uuid; created_order_id uuid; created_stop_id uuid; next_sequence_number smallint;
begin
  if target_planned_start_at is null or target_planned_end_at is null or target_planned_end_at <= target_planned_start_at then raise exception 'FIELD_DISPATCH_INVALID_WINDOW'; end if;
  select * into ticket_record from public.tickets where id=target_ticket_id for update;
  if ticket_record.id is null or not public.has_organization_role(ticket_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER','DISPATCHER']::public.platform_role[]) then raise exception 'FIELD_DISPATCH_NOT_AUTHORIZED'; end if;
  if ticket_record.operational_status not in ('NEW','TRIAGE','AWAITING_SCHEDULING','SCHEDULED','ASSIGNED') then raise exception 'FIELD_DISPATCH_INVALID_TICKET_STATE'; end if;
  if not exists(select 1 from public.technicians where id=target_technician_id and organization_id=ticket_record.organization_id and active) then raise exception 'FIELD_DISPATCH_INVALID_TECHNICIAN'; end if;
  if not exists(select 1 from public.customer_locations where id=target_location_id and organization_id=ticket_record.organization_id and active) then raise exception 'FIELD_DISPATCH_INVALID_LOCATION'; end if;
  select * into existing_order from public.service_orders where ticket_id=target_ticket_id for update;
  if existing_order.id is not null then raise exception 'FIELD_DISPATCH_ORDER_ALREADY_EXISTS'; end if;
  insert into public.service_orders(organization_id,ticket_id,contract_id,location_id,technician_id,scheduled_at,status,dispatched_at,local_contact_name,local_contact_phone,created_by,updated_by)
    values(ticket_record.organization_id,ticket_record.id,ticket_record.contract_id,target_location_id,target_technician_id,target_planned_start_at,'DISPATCHED',clock_timestamp(),nullif(trim(target_local_contact_name),''),nullif(trim(target_local_contact_phone),''),auth.uid(),auth.uid()) returning id into created_order_id;
  insert into public.field_service_routes(organization_id,technician_id,route_date,start_location,end_location,created_by,updated_by)
    values(ticket_record.organization_id,target_technician_id,target_planned_start_at::date,'{}'::jsonb,'{}'::jsonb,auth.uid(),auth.uid()) on conflict(organization_id,technician_id,route_date) do update set updated_by=auth.uid() returning id into created_route_id;
  select coalesce(max(sequence_number),0)::smallint+1 into next_sequence_number from public.field_service_route_stops where route_id=created_route_id;
  insert into public.field_service_route_stops(route_id,organization_id,service_order_id,sequence_number,planned_start_at,planned_end_at) values(created_route_id,ticket_record.organization_id,created_order_id,next_sequence_number,target_planned_start_at,target_planned_end_at) returning id into created_stop_id;
  update public.tickets set assigned_technician_id=target_technician_id,scheduled_at=target_planned_start_at,operational_status='ASSIGNED',version=version+1 where id=ticket_record.id;
  insert into public.service_order_events(service_order_id,organization_id,event_type,actor_id,details) values(created_order_id,ticket_record.organization_id,'CREATED',auth.uid(),jsonb_build_object('ticket_id',ticket_record.id,'location_id',target_location_id)),(created_order_id,ticket_record.organization_id,'DISPATCHED',auth.uid(),jsonb_build_object('technician_id',target_technician_id,'scheduled_at',target_planned_start_at,'route_id',created_route_id,'route_stop_id',created_stop_id));
  insert into public.ticket_status_history(ticket_id,organization_id,dimension,previous_status,next_status,actor_id,reason) values(ticket_record.id,ticket_record.organization_id,'OPERATIONAL',ticket_record.operational_status::text,'ASSIGNED',auth.uid(),'Despacho pela OS de Field Service');
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source) values(ticket_record.organization_id,auth.uid(),'FIELD_DISPATCHED_ATOMIC','service_order',created_order_id,jsonb_build_object('ticket_id',ticket_record.id,'technician_id',target_technician_id,'location_id',target_location_id,'route_stop_id',created_stop_id),'WEB');
  return query select so.id,so.order_number,created_stop_id from public.service_orders so where so.id=created_order_id;
end; $$;
revoke all on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text) from public;
grant execute on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text) to authenticated;

-- Redispatch follows the same rule: overlapping other OS records are allowed.
create or replace function public.redispatch_service_order(target_order_id uuid,target_technician_id uuid,target_planned_start_at timestamptz,target_planned_end_at timestamptz)
returns uuid language plpgsql security definer set search_path=public as $$
declare order_record public.service_orders%rowtype; ticket_record public.tickets%rowtype; previous_stop public.field_service_route_stops%rowtype; new_route public.field_service_routes%rowtype; new_stop_id uuid; next_sequence smallint;
begin
  if target_planned_start_at is null or target_planned_end_at is null or target_planned_end_at<=target_planned_start_at or target_planned_end_at-target_planned_start_at>interval '12 hours' or target_planned_start_at::date<>target_planned_end_at::date then raise exception 'FIELD_REDISPATCH_INVALID_WINDOW'; end if;
  select * into order_record from public.service_orders where id=target_order_id for update;
  if order_record.id is null or not public.has_organization_role(order_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER','DISPATCHER']::public.platform_role[]) then raise exception 'FIELD_REDISPATCH_NOT_AUTHORIZED'; end if;
  if order_record.status<>'TRIAGE' then raise exception 'FIELD_REDISPATCH_INVALID_STATE'; end if;
  if not exists(select 1 from public.technicians where id=target_technician_id and organization_id=order_record.organization_id and active) then raise exception 'FIELD_REDISPATCH_INVALID_TECHNICIAN'; end if;
  select * into ticket_record from public.tickets where id=order_record.ticket_id for update;
  if ticket_record.id is null or ticket_record.operational_status not in ('NEW','TRIAGE','AWAITING_SCHEDULING','SCHEDULED','ASSIGNED') then raise exception 'FIELD_REDISPATCH_INVALID_TICKET_STATE'; end if;
  select * into previous_stop from public.field_service_route_stops where service_order_id=order_record.id for update;
  if previous_stop.travel_started_at is not null or previous_stop.checked_in_at is not null or previous_stop.checked_out_at is not null then raise exception 'FIELD_REDISPATCH_ROUTE_ALREADY_STARTED'; end if;
  insert into public.field_service_routes(organization_id,technician_id,route_date,start_location,end_location,created_by,updated_by) values(order_record.organization_id,target_technician_id,target_planned_start_at::date,'{}'::jsonb,'{}'::jsonb,auth.uid(),auth.uid()) on conflict(organization_id,technician_id,route_date) do update set updated_by=auth.uid() returning * into new_route;
  if new_route.status not in ('PLANNED','IN_PROGRESS') then raise exception 'FIELD_REDISPATCH_ROUTE_CLOSED'; end if;
  select (coalesce(max(sequence_number),0)+1)::smallint into next_sequence from public.field_service_route_stops where route_id=new_route.id and service_order_id<>order_record.id;
  if previous_stop.id is null then insert into public.field_service_route_stops(route_id,organization_id,service_order_id,sequence_number,planned_start_at,planned_end_at) values(new_route.id,order_record.organization_id,order_record.id,next_sequence,target_planned_start_at,target_planned_end_at) returning id into new_stop_id; else update public.field_service_route_stops set route_id=new_route.id,sequence_number=next_sequence,planned_start_at=target_planned_start_at,planned_end_at=target_planned_end_at where id=previous_stop.id returning id into new_stop_id; end if;
  update public.service_order_partner_accesses set revoked_at=clock_timestamp() where service_order_id=order_record.id and revoked_at is null;
  update public.service_orders set technician_id=target_technician_id,scheduled_at=target_planned_start_at,status='DISPATCHED',dispatched_at=clock_timestamp(),updated_by=auth.uid() where id=order_record.id;
  update public.tickets set assigned_technician_id=target_technician_id,scheduled_at=target_planned_start_at,operational_status='ASSIGNED',version=version+1 where id=ticket_record.id;
  return new_stop_id;
end; $$;
revoke all on function public.redispatch_service_order(uuid,uuid,timestamptz,timestamptz) from public;
grant execute on function public.redispatch_service_order(uuid,uuid,timestamptz,timestamptz) to authenticated;
