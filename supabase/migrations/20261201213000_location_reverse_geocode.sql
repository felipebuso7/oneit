alter table public.service_order_location_events add column if not exists address_data jsonb;
alter table public.service_order_location_events add column if not exists address_provider text;
alter table public.service_order_location_events add column if not exists address_status text not null default 'PENDING';
