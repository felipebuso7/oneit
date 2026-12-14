-- Rollback manual da migration 20261214160000_ticket_location_and_rto_integrity.
-- Não altera linhas. Execute somente se a aplicação da migration precisar ser revertida.
begin;

drop policy if exists "members read valid field service rto" on public.field_service_rto_reports;
drop policy if exists "managers create field service rto" on public.field_service_rto_reports;
drop function if exists public.is_visible_field_service_rto(uuid, uuid);
create policy "members read field service rto" on public.field_service_rto_reports
  for select to authenticated using (public.is_organization_member(organization_id));
create policy "managers create field service rto" on public.field_service_rto_reports
  for insert to authenticated with check (
    public.has_organization_role(organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[])
  );

drop trigger if exists field_service_rto_validate_parent on public.field_service_rto_reports;
drop trigger if exists tickets_prevent_physical_delete on public.tickets;
drop trigger if exists collaborators_validate_location_scope on public.collaborators;
drop trigger if exists collaborators_audit_location_change on public.collaborators;
drop trigger if exists tickets_audit_location_change on public.tickets;

drop function if exists public.validate_field_service_rto_parent();
drop function if exists public.prevent_ticket_physical_delete();
drop function if exists public.validate_collaborator_location_scope();
drop function if exists public.audit_collaborator_location_change();
drop function if exists public.audit_ticket_location_change();

alter table public.tickets drop constraint if exists tickets_requester_customer_org_fkey;
alter table public.collaborators drop constraint if exists collaborators_location_org_fkey;
alter table public.tickets drop constraint if exists tickets_location_customer_org_fkey;
alter table public.service_orders drop constraint if exists service_orders_location_org_fkey;
alter table public.field_service_rto_reports drop constraint if exists field_service_rto_ticket_org_fkey;
alter table public.field_service_rto_reports drop constraint if exists field_service_rto_order_ticket_org_fkey;

drop index if exists public.customer_locations_id_org_customer_uq;
drop index if exists public.customer_locations_id_org_uq;
drop index if exists public.collaborators_id_org_customer_uq;
drop index if exists public.tickets_id_org_uq;
drop index if exists public.service_orders_id_ticket_org_uq;

commit;
