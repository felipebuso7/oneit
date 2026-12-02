-- Gestão completa de solicitantes. A função deriva a organização do registro
-- alvo; nenhum identificador de tenant vindo do cliente é confiado.
create or replace function public.update_collaborator_profile(
  target_collaborator_id uuid,
  target_employee_number text,
  target_full_name text,
  target_primary_email text default null,
  target_phone text default null,
  target_customer_id uuid default null,
  target_department_unit_id uuid default null,
  target_location_id uuid default null,
  target_manager_collaborator_id uuid default null,
  target_status public.collaborator_status default null,
  target_inactive_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.collaborators%rowtype;
  normalized_email text;
  primary_alias_id uuid;
begin
  select * into item from public.collaborators where id = target_collaborator_id for update;
  if item.id is null or not public.has_organization_role(item.organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then
    raise exception 'COLLABORATOR_NOT_AUTHORIZED';
  end if;
  if coalesce(length(trim(target_employee_number)), 0) not between 1 and 100
     or coalesce(length(trim(target_full_name)), 0) not between 2 and 240 then
    raise exception 'COLLABORATOR_INVALID_INPUT';
  end if;
  if target_status = 'INACTIVE' and coalesce(length(trim(target_inactive_reason)), 0) < 3 then
    raise exception 'COLLABORATOR_INACTIVE_REASON_REQUIRED';
  end if;
  normalized_email := nullif(lower(trim(target_primary_email)), '');
  if normalized_email is not null and position('@' in normalized_email) <= 1 then
    raise exception 'COLLABORATOR_INVALID_EMAIL';
  end if;
  if target_customer_id is not null and not exists (
    select 1 from public.customers c where c.id = target_customer_id and c.organization_id = item.organization_id
  ) then raise exception 'COLLABORATOR_INVALID_CUSTOMER'; end if;
  if target_department_unit_id is not null and not exists (
    select 1 from public.organization_units u where u.id = target_department_unit_id and u.organization_id = item.organization_id and u.unit_type = 'DEPARTMENT' and u.active
  ) then raise exception 'COLLABORATOR_INVALID_DEPARTMENT'; end if;
  if target_location_id is not null and not exists (
    select 1 from public.customer_locations l where l.id = target_location_id and l.organization_id = item.organization_id and l.active and (target_customer_id is null or l.customer_id = target_customer_id)
  ) then raise exception 'COLLABORATOR_INVALID_LOCATION'; end if;
  if target_manager_collaborator_id is not null and (target_manager_collaborator_id = item.id or not exists (
    select 1 from public.collaborators manager where manager.id = target_manager_collaborator_id and manager.organization_id = item.organization_id and manager.status = 'ACTIVE'
  )) then raise exception 'COLLABORATOR_INVALID_MANAGER'; end if;
  if normalized_email is not null and exists (
    select 1 from public.collaborator_email_aliases alias_record
    where alias_record.organization_id = item.organization_id and alias_record.active and lower(alias_record.email) = normalized_email and alias_record.collaborator_id <> item.id
  ) then raise exception 'COLLABORATOR_EMAIL_ALREADY_USED'; end if;

  update public.collaborators
     set employee_number = trim(target_employee_number),
         full_name = trim(target_full_name),
         customer_id = target_customer_id,
         phone = nullif(trim(target_phone), ''),
         department_unit_id = target_department_unit_id,
         location_id = target_location_id,
         manager_collaborator_id = target_manager_collaborator_id,
         status = coalesce(target_status, status),
         inactive_reason = case when target_status = 'INACTIVE' then trim(target_inactive_reason) when target_status = 'ACTIVE' then null else inactive_reason end,
         inactive_at = case when target_status = 'INACTIVE' then coalesce(inactive_at, now()) when target_status = 'ACTIVE' then null else inactive_at end,
         inactive_by = case when target_status = 'INACTIVE' then auth.uid() when target_status = 'ACTIVE' then null else inactive_by end,
         updated_at = now()
   where id = item.id;

  if normalized_email is null then
    update public.collaborator_email_aliases
       set active = false, is_primary = false, updated_at = now()
     where collaborator_id = item.id and is_primary and active;
  else
    select id into primary_alias_id from public.collaborator_email_aliases where collaborator_id = item.id and is_primary and active order by created_at limit 1 for update;
    if primary_alias_id is null then
      insert into public.collaborator_email_aliases(organization_id, collaborator_id, email, is_primary, verified_at)
      values(item.organization_id, item.id, normalized_email, true, null);
    else
      update public.collaborator_email_aliases
         set verified_at = case when email is distinct from normalized_email then null else verified_at end,
             email = normalized_email, active = true, is_primary = true, updated_at = now()
       where id = primary_alias_id;
    end if;
    update public.collaborator_email_aliases set is_primary = false, updated_at = now() where collaborator_id = item.id and id is distinct from primary_alias_id and is_primary;
  end if;

  insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, after_value, source)
  values(item.organization_id, auth.uid(), case when target_status = 'INACTIVE' then 'COLLABORATOR_DEACTIVATED' when target_status = 'ACTIVE' and item.status = 'INACTIVE' then 'COLLABORATOR_REACTIVATED' else 'COLLABORATOR_UPDATED' end, 'collaborator', item.id,
    jsonb_build_object('full_name', trim(target_full_name), 'customer_id', target_customer_id, 'department_unit_id', target_department_unit_id, 'location_id', target_location_id, 'status', coalesce(target_status, item.status), 'has_primary_email', normalized_email is not null), 'WEB');
  return item.id;
end;
$$;
revoke all on function public.update_collaborator_profile(uuid,text,text,text,text,uuid,uuid,uuid,uuid,public.collaborator_status,text) from public;
grant execute on function public.update_collaborator_profile(uuid,text,text,text,text,uuid,uuid,uuid,uuid,public.collaborator_status,text) to authenticated;

create or replace function public.delete_collaborator(target_collaborator_id uuid)
returns table(deleted boolean, linked_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.collaborators%rowtype;
  links integer := 0;
begin
  select * into item from public.collaborators where id = target_collaborator_id for update;
  if item.id is null or not public.has_organization_role(item.organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then
    raise exception 'COLLABORATOR_NOT_AUTHORIZED';
  end if;
  select count(*) into links from (
    select id from public.tickets where requester_collaborator_id = item.id
    union all select id from public.collaborator_assignments where collaborator_id = item.id
    union all select id from public.assets where assigned_collaborator_id = item.id
    union all select id from public.collaborators where manager_collaborator_id = item.id
  ) linked;
  if links > 0 then raise exception 'COLLABORATOR_HAS_LINKS:%', links; end if;
  insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, after_value, source)
  values(item.organization_id, auth.uid(), 'COLLABORATOR_DELETED', 'collaborator', item.id, jsonb_build_object('full_name', item.full_name, 'employee_number', item.employee_number), 'WEB');
  delete from public.collaborator_email_aliases where collaborator_id = item.id;
  delete from public.collaborators where id = item.id;
  return query select true, 0;
end;
$$;
revoke all on function public.delete_collaborator(uuid) from public;
grant execute on function public.delete_collaborator(uuid) to authenticated;
