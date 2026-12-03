-- Central command for assigning a technician visit.
--
-- The existing dispatch_ticket_to_field RPC remains the low-level atomic
-- operation. This wrapper makes delivery metadata part of the same database
-- transaction and gives the API one stable command for automatic and manual
-- delivery. No WhatsApp message is sent by PostgreSQL.

create or replace function public.create_technician_dispatch(
  target_ticket_id uuid,
  target_technician_id uuid,
  target_location_id uuid,
  target_planned_start_at timestamptz,
  target_planned_end_at timestamptz,
  target_local_contact_name text default null,
  target_local_contact_phone text default null,
  target_delivery_mode text default 'automatic',
  target_dispatch_request_id text default null,
  target_partner_whatsapp text default null,
  target_partner_order_number text default null
)
returns table(
  service_order_id uuid,
  order_number text,
  route_stop_id uuid,
  delivery_mode text,
  message_status text,
  dispatch_request_id text,
  already_persisted boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  ticket_record public.tickets%rowtype;
  existing_order public.service_orders%rowtype;
  dispatched record;
  persisted_order public.service_orders%rowtype;
  effective_mode text := coalesce(nullif(trim(target_delivery_mode), ''), 'automatic');
begin
  if effective_mode not in ('automatic', 'manual') then
    raise exception 'FIELD_DISPATCH_INVALID_DELIVERY_MODE';
  end if;
  if target_planned_start_at is null or target_planned_end_at is null
     or target_planned_end_at <= target_planned_start_at then
    raise exception 'FIELD_DISPATCH_INVALID_WINDOW';
  end if;

  -- Serialize all attempts for the same ticket. This also makes a retry after
  -- a lost response deterministic instead of creating a second assignment.
  select * into ticket_record
    from public.tickets
   where id = target_ticket_id
   for update;
  if ticket_record.id is null
     or not public.has_organization_role(
       ticket_record.organization_id,
       array['SUPER_ADMIN','ORG_ADMIN','MANAGER','DISPATCHER']::public.platform_role[]
     ) then
    raise exception 'FIELD_DISPATCH_NOT_AUTHORIZED';
  end if;

  select * into existing_order
    from public.service_orders
   where ticket_id = target_ticket_id
   for update;
  if existing_order.id is not null then
    if target_dispatch_request_id is not null
       and existing_order.dispatch_request_id = target_dispatch_request_id then
      return query
        select existing_order.id,
               existing_order.order_number,
               (select stop.id from public.field_service_route_stops stop where stop.service_order_id = existing_order.id order by stop.created_at desc nulls last limit 1),
               existing_order.dispatch_delivery_mode,
               existing_order.dispatch_message_status,
               existing_order.dispatch_request_id,
               true;
      return;
    end if;
    raise exception 'FIELD_DISPATCH_ORDER_ALREADY_EXISTS';
  end if;

  -- The 11-argument call is intentionally explicit: it selects the partner
  -- aware RPC and keeps OS, route stop, ticket status, events and partner
  -- assignment inside its transaction.
  select * into dispatched
    from public.dispatch_ticket_to_field(
      target_ticket_id,
      target_technician_id,
      target_location_id,
      target_planned_start_at,
      target_planned_end_at,
      target_local_contact_name,
      target_local_contact_phone,
      target_partner_whatsapp,
      target_partner_order_number
    );

  update public.service_orders
     set dispatch_delivery_mode = effective_mode,
         dispatch_message_status = case when effective_mode = 'manual' then 'pending_manual_send' else 'automatic_send_failed' end,
         dispatch_request_id = nullif(trim(target_dispatch_request_id), ''),
         dispatch_message_template_version = 'field-service-whatsapp-v1',
         updated_by = auth.uid()
   where id = dispatched.service_order_id
   returning * into persisted_order;
  if not found then
    raise exception 'FIELD_DISPATCH_METADATA_NOT_PERSISTED';
  end if;

  insert into public.audit_logs(
    organization_id, actor_id, action, entity_type, entity_id, after_value, source
  ) values (
    persisted_order.organization_id,
    auth.uid(),
    'FIELD_DISPATCH_DELIVERY_MODE_SET',
    'service_order',
    persisted_order.id,
    jsonb_build_object(
      'ticket_id', persisted_order.ticket_id,
      'technician_id', persisted_order.technician_id,
      'delivery_mode', effective_mode,
      'message_status', persisted_order.dispatch_message_status,
      'dispatch_request_id', persisted_order.dispatch_request_id,
      'route_stop_id', dispatched.route_stop_id
    ),
    'WEB'
  );

  return query
    select persisted_order.id,
           persisted_order.order_number,
           dispatched.route_stop_id,
           persisted_order.dispatch_delivery_mode,
           persisted_order.dispatch_message_status,
           persisted_order.dispatch_request_id,
           false;
end;
$$;

revoke all on function public.create_technician_dispatch(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text) from public;
grant execute on function public.create_technician_dispatch(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text) to authenticated;
