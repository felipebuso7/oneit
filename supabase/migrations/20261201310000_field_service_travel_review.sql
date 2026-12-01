create table if not exists public.service_order_travel_reviews (
  service_order_id uuid primary key references public.service_orders(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  origin_address text,
  destination_address text,
  origin_event_id uuid references public.service_order_location_events(id) on delete restrict,
  destination_event_id uuid references public.service_order_location_events(id) on delete restrict,
  travel_started_at timestamptz,
  checked_in_at timestamptz,
  one_way_km numeric(12,3),
  return_km numeric(12,3),
  total_km numeric(12,3),
  route_status text not null default 'PENDING' check (route_status in ('PENDING','CALCULATED','MANUALLY_CONFIRMED','INVALIDATED')),
  route_source text not null default 'PENDING' check (route_source in ('PENDING','ROUTING_PROVIDER','MANUAL_ENTRY','MANUAL_CONFIRMATION','AUTHORIZED_FALLBACK')),
  manual_reason text,
  manual_confirmed_by uuid references public.user_profiles(id) on delete set null,
  manual_confirmed_at timestamptz,
  updated_by uuid references public.user_profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (one_way_km is null or one_way_km >= 0),
  check (return_km is null or return_km >= 0),
  check (total_km is null or total_km >= 0)
);
alter table public.service_order_travel_reviews enable row level security;
create index if not exists service_order_travel_reviews_org_idx on public.service_order_travel_reviews(organization_id);
drop policy if exists "members read travel reviews" on public.service_order_travel_reviews;
create policy "members read travel reviews" on public.service_order_travel_reviews for select to authenticated using (public.is_organization_member(organization_id));
drop policy if exists "managers write travel reviews" on public.service_order_travel_reviews;
create policy "managers write travel reviews" on public.service_order_travel_reviews for all to authenticated using (public.has_organization_role(organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[])) with check (public.has_organization_role(organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]));
