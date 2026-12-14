-- Técnico acessa somente os dados necessários aos chamados que lhe foram atribuídos.
-- Usuários com outros papéis na organização preservam a leitura operacional existente.
create or replace function public.is_organization_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles role_record
    where role_record.user_id = auth.uid()
      and role_record.organization_id = target_organization_id
      and role_record.role <> 'TECHNICIAN'
  );
$$;

create or replace function public.is_ticket_assigned_to_current_user(target_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.technicians technician_record
    join public.user_profiles profile_record on profile_record.id = technician_record.user_id
    join public.user_roles role_record
      on role_record.user_id = technician_record.user_id
     and role_record.organization_id = technician_record.organization_id
     and role_record.role = 'TECHNICIAN'
    where technician_record.id = target_technician_id
      and technician_record.user_id = auth.uid()
      and technician_record.active
      and profile_record.active
  );
$$;

revoke all on function public.is_ticket_assigned_to_current_user(uuid) from public;
grant execute on function public.is_ticket_assigned_to_current_user(uuid) to authenticated;

create policy "technicians read own role"
on public.user_roles for select to authenticated
using (user_id = auth.uid() and role = 'TECHNICIAN');

create policy "technicians read own profile record"
on public.technicians for select to authenticated
using (user_id = auth.uid() and active);

create policy "technicians read assigned organization"
on public.organizations for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.organization_id = organizations.id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read assigned customers"
on public.customers for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.customer_id = customers.id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read assigned contracts"
on public.contracts for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.contract_id = contracts.id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read assigned regions"
on public.regions for select to authenticated
using (
  exists (select 1 from public.technicians own_technician
          where own_technician.user_id = auth.uid()
            and own_technician.primary_region_id = regions.id and own_technician.active)
  or exists (select 1 from public.customer_locations location_record
             join public.tickets ticket_record on ticket_record.location_id = location_record.id
             where location_record.region_id = regions.id
               and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id))
);

create policy "technicians read locations for assigned tickets"
on public.customer_locations for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.location_id = customer_locations.id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read contacts for assigned tickets"
on public.location_contacts for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.requester_contact_id = location_contacts.id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read own service orders"
on public.service_orders for select to authenticated
using (
  exists (select 1 from public.technicians own_technician
          where own_technician.user_id = auth.uid()
            and own_technician.id = service_orders.technician_id and own_technician.active)
  or exists (select 1 from public.tickets ticket_record
             where ticket_record.id = service_orders.ticket_id
               and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id))
);

create policy "technicians read assigned checklist templates"
on public.checklist_templates for select to authenticated
using (organization_id is not null and exists (
  select 1 from public.tickets ticket_record
  where ticket_record.organization_id = checklist_templates.organization_id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read materials for assigned organizations"
on public.materials for select to authenticated
using (organization_id is not null and exists (
  select 1 from public.tickets ticket_record
  where ticket_record.organization_id = materials.organization_id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

create policy "technicians read own field service mapping"
on public.field_service_technicians for select to authenticated
using (exists (
  select 1 from public.technicians own_technician
  where own_technician.user_id = auth.uid()
    and own_technician.id = field_service_technicians.operational_technician_id
    and own_technician.organization_id = field_service_technicians.organization_id
    and own_technician.active
));

create policy "technicians read attachments for assigned tickets"
on public.ticket_attachments for select to authenticated
using (exists (
  select 1 from public.tickets ticket_record
  where ticket_record.id = ticket_attachments.ticket_id
    and public.is_ticket_assigned_to_current_user(ticket_record.assigned_technician_id)
));

-- Provisioning is server-only. It creates the minimum profile/role linkage,
-- verifies the invited identity and organization admin, and records audit.
create or replace function public.provision_technician_portal_access(
  target_technician_id uuid,
  target_auth_user_id uuid,
  target_actor_id uuid
) returns table (technician_id uuid, user_id uuid, organization_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  technician_record public.technicians%rowtype;
  profile_record public.user_profiles%rowtype;
  invited_email text;
  role_rows integer;
  previous_user_id uuid;
begin
  select * into technician_record
  from public.technicians
  where id = target_technician_id and active
  for update;

  if not found then raise exception 'TECHNICIAN_NOT_FOUND_OR_INACTIVE'; end if;
  if technician_record.email is null or length(trim(technician_record.email)) = 0 then
    raise exception 'TECHNICIAN_EMAIL_REQUIRED';
  end if;

  if not exists (
    select 1 from public.user_roles actor_role
    where actor_role.user_id = target_actor_id
      and actor_role.organization_id = technician_record.organization_id
      and actor_role.role in ('SUPER_ADMIN','ORG_ADMIN')
  ) then raise exception 'TECHNICIAN_ACCESS_ADMIN_FORBIDDEN'; end if;
  if not exists (
    select 1 from public.user_profiles actor_profile
    where actor_profile.id = target_actor_id and actor_profile.active
  ) then raise exception 'TECHNICIAN_ACCESS_ACTOR_INACTIVE'; end if;
  if not exists (
    select 1 from public.organizations organization_record
    where organization_record.id = technician_record.organization_id and organization_record.active
  ) then raise exception 'TECHNICIAN_ORGANIZATION_INACTIVE'; end if;

  select lower(auth_user.email) into invited_email
  from auth.users auth_user
  where auth_user.id = target_auth_user_id;

  if invited_email is null or invited_email <> lower(trim(technician_record.email)) then
    raise exception 'TECHNICIAN_AUTH_EMAIL_MISMATCH';
  end if;
  if exists (
    select 1 from public.user_roles existing_role
    where existing_role.user_id = target_auth_user_id
      and (existing_role.organization_id <> technician_record.organization_id or existing_role.role <> 'TECHNICIAN')
  ) then raise exception 'TECHNICIAN_AUTH_ROLE_CONFLICT'; end if;

  previous_user_id := technician_record.user_id;
  if previous_user_id is not null and previous_user_id <> target_auth_user_id then
    raise exception 'TECHNICIAN_ALREADY_LINKED';
  end if;

  select * into profile_record
  from public.user_profiles
  where id = target_auth_user_id
  for update;

  if found then
    if not profile_record.active then raise exception 'TECHNICIAN_PROFILE_INACTIVE'; end if;
    if lower(profile_record.email) <> invited_email then raise exception 'TECHNICIAN_PROFILE_EMAIL_MISMATCH'; end if;
  else
    insert into public.user_profiles (id, full_name, email)
    values (target_auth_user_id, technician_record.full_name, invited_email);
  end if;

  insert into public.user_roles (user_id, organization_id, role)
  values (target_auth_user_id, technician_record.organization_id, 'TECHNICIAN')
  on conflict (user_id, organization_id, role) do nothing;
  get diagnostics role_rows = row_count;

  update public.technicians
  set user_id = target_auth_user_id
  where id = target_technician_id
    and organization_id = technician_record.organization_id
    and active
    and (user_id is null or user_id = target_auth_user_id);

  if not found then raise exception 'TECHNICIAN_LINK_NOT_PERSISTED'; end if;

  if previous_user_id is null or role_rows > 0 then
    insert into public.audit_logs (
      organization_id, actor_id, action, entity_type, entity_id, before_value, after_value, source
    ) values (
      technician_record.organization_id, target_actor_id,
      'TECHNICIAN_PORTAL_ACCESS_PROVISIONED', 'technician', target_technician_id,
      jsonb_build_object('user_id', previous_user_id),
      jsonb_build_object('user_id', target_auth_user_id, 'role', 'TECHNICIAN'), 'WEB'
    );
  end if;

  return query select target_technician_id, target_auth_user_id, technician_record.organization_id;
end;
$$;

revoke all on function public.provision_technician_portal_access(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.provision_technician_portal_access(uuid,uuid,uuid) to service_role;

comment on function public.provision_technician_portal_access(uuid,uuid,uuid) is
  'Links a confirmed or invited Auth identity to one active technician in the same organization; server-only and audited.';
