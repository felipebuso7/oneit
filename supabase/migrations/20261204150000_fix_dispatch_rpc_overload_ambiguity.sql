-- Keep the baseline and partner signatures, but remove the ambiguous
-- internal call by giving the original seven-argument function a unique name.
-- No data is deleted; this only renames/redefines functions and preserves
-- their authenticated grants.

alter function public.dispatch_ticket_to_field(
  uuid, uuid, uuid, timestamptz, timestamptz, text, text
) rename to dispatch_ticket_to_field_base;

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
