alter table public.service_orders
  add column if not exists dispatch_delivery_mode text not null default 'automatic',
  add column if not exists dispatch_message_status text not null default 'automatic_send_failed',
  add column if not exists dispatch_request_id text,
  add column if not exists dispatch_message_template_version text;

alter table public.service_orders
  drop constraint if exists service_orders_dispatch_delivery_mode_check,
  drop constraint if exists service_orders_dispatch_message_status_check;

alter table public.service_orders
  add constraint service_orders_dispatch_delivery_mode_check
    check (dispatch_delivery_mode in ('automatic','manual')),
  add constraint service_orders_dispatch_message_status_check
    check (dispatch_message_status in ('manual_message_ready','pending_manual_send','whatsapp_sent','automatic_send_failed'));

create unique index if not exists service_orders_dispatch_request_unique
  on public.service_orders(organization_id, dispatch_request_id)
  where dispatch_request_id is not null;
