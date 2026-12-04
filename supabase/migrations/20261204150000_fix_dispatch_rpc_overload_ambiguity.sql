-- Resolve the coexistence of the baseline and partner dispatch overloads.
-- The partner function has nullable trailing arguments, so an unqualified
-- seven-argument call is ambiguous in PostgreSQL. Keep both public signatures
-- and route their shared atomic work through a uniquely named helper.

alter function public.dispatch_ticket_to_field(
  uuid, uuid, uuid, timestamptz, timestamptz, text, text
) rename to dispatch_ticket_to_field_base;

create or replace function public.dispatch_ticket_to_field_base(
  target_ticket_id uuid, target_technician_id uuid, target_location_id uuid,
  target_planned_start_at timestamptz, target_planned_end_at timestamptz,
  target_local_contact_name text default null, target_local_contact_phone text default null
)
returns table(service_order_id uuid, order_number text, route_stop_id uuid)
language plpgsql security definer set search_path=public as $$
declare
  ticket_record public.tickets%rowtype;
  existing_order public.service_orders%rowtype;
  created_route_id uuid;
  created_order_id uuid;
  created_stop_id uuid;
  next_sequence_number smallint;
begin
  if target_planned_start_at is null or target_planned_end_at is null
     or target_planned_end_at <= target_planned_start_at then
    raise exception 'FIELD_DISPATCH_INVALID_WINDOW';
  end if;
  select * into ticket_record from public.tickets where id = target_ticket_id for update;
  if ticket_record.id is null or not public.has_organization_role(
    ticket_record.organization_id,
    array['SUPER_ADMIN','ORG_ADMIN','MANAGER','DISPATCHER']::public.platform_role[]
  ) then raise exception 'FIELD_DISPATCH_NOT_AUTHORIZED'; end if;
  if ticket_record.operational_status not in ('NEW','TRIAGE','AWAITING_SCHEDULING','SCHEDULED','ASSIGNED') then
    raise exception 'FIELD_DISPATCH_INVALID_TICKET_STATE';
  end if;
  if not exists (
    select 1 from public.technicians
    where id = target_technician_id and organization_id = ticket_record.organization_id and active
  ) then raise exception 'FIELD_DISPATCH_INVALID_TECHNICIAN'; end if;
  if not exists (
    select 1 from public.customer_locations
    where id = target_location_id and organization_id = ticket_record.organization_id and active
  ) then raise exception 'FIELD_DISPATCH_INVALID_LOCATION'; end if;

  select * into existing_order from public.service_orders where ticket_id = target_ticket_id for update;
  if existing_order.id is not null then raise exception 'FIELD_DISPATCH_ORDER_ALREADY_EXISTS'; end if;

  insert into public.service_orders(
    organization_id, ticket_id, contract_id, location_id, technician_id,
    scheduled_at, status, dispatched_at, local_contact_name, local_contact_phone,
    created_by, updated_by
  ) values (
    ticket_record.organization_id, ticket_record.id, ticket_record.contract_id,
    target_location_id, target_technician_id, target_planned_start_at,
    'DISPATCHED', clock_timestamp(), nullif(trim(target_local_contact_name),''),
    nullif(trim(target_local_contact_phone),''), auth.uid(), auth.uid()
  ) returning id into created_order_id;

  insert into public.field_service_routes(
    organization_id, technician_id, route_date, start_location, end_location,
    created_by, updated_by
  ) values (
    ticket_record.organization_id, target_technician_id,
    target_planned_start_at::date, '{}'::jsonb, '{}'::jsonb, auth.uid(), auth.uid()
  ) on conflict(organization_id, technician_id, route_date)
    do update set updated_by = auth.uid()
    returning id into created_route_id;

  select coalesce(max(sequence_number), 0)::smallint + 1 into next_sequence_number
    from public.field_service_route_stops where route_id = created_route_id;
  insert into public.field_service_route_stops(
    route_id, organization_id, service_order_id, sequence_number,
    planned_start_at, planned_end_at
  ) values (
    created_route_id, ticket_record.organization_id, created_order_id,
    next_sequence_number, target_planned_start_at, target_planned_end_at
  ) returning id into created_stop_id;

  update public.tickets set assigned_technician_id = target_technician_id,
    scheduled_at = target_planned_start_at, operational_status = 'ASSIGNED',
    version = version + 1 where id = ticket_record.id;

  insert into public.service_order_events(service_order_id, organization_id, event_type, actor_id, details)
  values
    (created_order_id, ticket_record.organization_id, 'CREATED', auth.uid(),
      jsonb_build_object('ticket_id', ticket_record.id, 'location_id', target_location_id)),
    (created_order_id, ticket_record.organization_id, 'DISPATCHED', auth.uid(),
      jsonb_build_object('technician_id', target_technician_id,
        'scheduled_at', target_planned_start_at, 'route_id', created_route_id,
        'route_stop_id', created_stop_id));
  insert into public.ticket_status_history(
    ticket_id, organization_id, dimension, previous_status, next_status, actor_id, reason
  ) values (
    ticket_record.id, ticket_record.organization_id, 'OPERATIONAL',
    ticket_record.operational_status::text, 'ASSIGNED', auth.uid(),
    'Despacho pela OS de Field Service'
  );
  insert into public.audit_logs(
    organization_id, actor_id, action, entity_type, entity_id, after_value, source
  ) values (
    ticket_record.organization_id, auth.uid(), 'FIELD_DISPATCHED_ATOMIC',
    'service_order', created_order_id,
    jsonb_build_object('ticket_id', ticket_record.id,
      'technician_id', target_technician_id, 'location_id', target_location_id,
      'route_stop_id', created_stop_id), 'WEB'
  );
  return query select so.id, so.order_number, created_stop_id
    from public.service_orders so where so.id = created_order_id;
end; $$;

create or replace function public.dispatch_ticket_to_field(
  target_ticket_id uuid, target_technician_id uuid, target_location_id uuid,
  target_planned_start_at timestamptz, target_planned_end_at timestamptz,
  target_local_contact_name text default null, target_local_contact_phone text default null
)
returns table(service_order_id uuid, order_number text, route_stop_id uuid)
language sql security definer set search_path=public as $$
  select * from public.dispatch_ticket_to_field_base(
    target_ticket_id, target_technician_id, target_location_id,
    target_planned_start_at, target_planned_end_at,
    target_local_contact_name, target_local_contact_phone
  );
$$;

create or replace function public.dispatch_ticket_to_field(
  target_ticket_id uuid, target_technician_id uuid, target_location_id uuid,
  target_planned_start_at timestamptz, target_planned_end_at timestamptz,
  target_local_contact_name text default null, target_local_contact_phone text default null,
  target_partner_whatsapp text default null, target_partner_order_number text default null
)
returns table(service_order_id uuid, order_number text, route_stop_id uuid)
language plpgsql security definer set search_path=public as $$
declare dispatched record; technician_is_partner boolean;
begin
  select fs.technician_type = 'partner' into technician_is_partner
    from public.field_service_technicians fs
   where fs.operational_technician_id = target_technician_id and fs.active limit 1;
  if technician_is_partner and (target_partner_whatsapp is null or target_partner_whatsapp !~ '^\\+?[1-9][0-9]{7,14}$') then
    raise exception 'FIELD_DISPATCH_PARTNER_WHATSAPP_REQUIRED';
  end if;
  select * into dispatched from public.dispatch_ticket_to_field_base(
    target_ticket_id, target_technician_id, target_location_id,
    target_planned_start_at, target_planned_end_at,
    target_local_contact_name, target_local_contact_phone
  );
  update public.service_orders
     set partner_whatsapp = case when technician_is_partner then target_partner_whatsapp else null end,
         partner_order_number = case when technician_is_partner then nullif(target_partner_order_number, '') else null end,
         updated_by = auth.uid()
   where id = dispatched.service_order_id;
  if technician_is_partner then
    insert into public.service_order_partner_assignments(
      organization_id, service_order_id, technician_id, partner_whatsapp,
      partner_order_number, created_by
    ) select so.organization_id, so.id, so.technician_id, target_partner_whatsapp,
      nullif(target_partner_order_number, ''), auth.uid()
      from public.service_orders so where so.id = dispatched.service_order_id;
  end if;
  return query select dispatched.service_order_id, dispatched.order_number, dispatched.route_stop_id;
end; $$;

revoke all on function public.dispatch_ticket_to_field_base(uuid,uuid,uuid,timestamptz,timestamptz,text,text) from public;
grant execute on function public.dispatch_ticket_to_field_base(uuid,uuid,uuid,timestamptz,timestamptz,text,text) to authenticated;
revoke all on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text) from public;
grant execute on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text) to authenticated;
revoke all on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text) from public;
grant execute on function public.dispatch_ticket_to_field(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text) to authenticated;
