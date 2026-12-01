alter table public.field_service_order_lpu_lines
  add column if not exists active boolean not null default true,
  add column if not exists original_quantity numeric(12,3),
  add column if not exists removed_at timestamptz,
  add column if not exists removed_by uuid references public.user_profiles(id) on delete set null,
  add column if not exists removal_reason text;

-- Existing immutable rows intentionally remain untouched. RPCs use quantity as
-- the original value when this new audit column is null.

create table if not exists public.field_service_order_lpu_line_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  service_order_id uuid not null references public.service_orders(id) on delete restrict,
  lpu_line_id uuid not null references public.field_service_order_lpu_lines(id) on delete restrict,
  action text not null check (action in ('REMOVED','RESTORED','QUANTITY_UPDATED')),
  previous_quantity numeric(12,3),
  new_quantity numeric(12,3),
  reason text,
  actor_id uuid references public.user_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.field_service_order_lpu_line_revisions enable row level security;
create policy "managers read lpu line revisions" on public.field_service_order_lpu_line_revisions for select to authenticated using (public.is_organization_member(organization_id));

create or replace function public.remove_field_service_order_lpu_line(target_line_id uuid, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare line public.field_service_order_lpu_lines%rowtype;
begin
  select * into line from public.field_service_order_lpu_lines where id=target_line_id for update;
  if line.id is null or not public.has_organization_role(line.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'LPU_NOT_AUTHORIZED'; end if;
  if line.active=false then raise exception 'LPU_LINE_ALREADY_REMOVED'; end if;
  if target_reason is null or length(trim(target_reason)) < 3 then raise exception 'LPU_REMOVAL_REASON_REQUIRED'; end if;
  update public.field_service_order_lpu_lines set active=false, removed_at=clock_timestamp(), removed_by=auth.uid(), removal_reason=trim(target_reason) where id=line.id;
  insert into public.field_service_order_lpu_line_revisions(organization_id,service_order_id,lpu_line_id,action,previous_quantity,new_quantity,reason,actor_id) values(line.organization_id,line.service_order_id,line.id,'REMOVED',line.quantity,0,trim(target_reason),auth.uid());
end; $$;

create or replace function public.restore_field_service_order_lpu_line(target_line_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare line public.field_service_order_lpu_lines%rowtype; restore_quantity numeric;
begin
  select * into line from public.field_service_order_lpu_lines where id=target_line_id for update;
  if line.id is null or not public.has_organization_role(line.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'LPU_NOT_AUTHORIZED'; end if;
  if line.active=true then raise exception 'LPU_LINE_ALREADY_ACTIVE'; end if;
  restore_quantity:=coalesce(line.original_quantity,line.quantity);
  update public.field_service_order_lpu_lines set active=true, quantity=restore_quantity, removed_at=null, removed_by=null, removal_reason=null where id=line.id;
  insert into public.field_service_order_lpu_line_revisions(organization_id,service_order_id,lpu_line_id,action,previous_quantity,new_quantity,actor_id) values(line.organization_id,line.service_order_id,line.id,'RESTORED',line.quantity,restore_quantity,auth.uid());
end; $$;

create or replace function public.update_field_service_order_lpu_line_quantity(target_line_id uuid, target_quantity numeric, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare line public.field_service_order_lpu_lines%rowtype;
begin
  select * into line from public.field_service_order_lpu_lines where id=target_line_id for update;
  if line.id is null or not public.has_organization_role(line.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'LPU_NOT_AUTHORIZED'; end if;
  if line.active=false then raise exception 'LPU_LINE_REMOVED'; end if;
  if target_quantity is null or target_quantity <= 0 or target_quantity > 100000 then raise exception 'LPU_INVALID_QUANTITY'; end if;
  if target_reason is null or length(trim(target_reason)) < 3 then raise exception 'LPU_QUANTITY_REASON_REQUIRED'; end if;
  update public.field_service_order_lpu_lines set quantity=target_quantity where id=line.id;
  insert into public.field_service_order_lpu_line_revisions(organization_id,service_order_id,lpu_line_id,action,previous_quantity,new_quantity,reason,actor_id) values(line.organization_id,line.service_order_id,line.id,'QUANTITY_UPDATED',line.quantity,target_quantity,trim(target_reason),auth.uid());
end; $$;

revoke all on function public.remove_field_service_order_lpu_line(uuid,text), public.restore_field_service_order_lpu_line(uuid), public.update_field_service_order_lpu_line_quantity(uuid,numeric,text) from public;
grant execute on function public.remove_field_service_order_lpu_line(uuid,text), public.restore_field_service_order_lpu_line(uuid), public.update_field_service_order_lpu_line_quantity(uuid,numeric,text) to authenticated;

-- A re-application explicitly restores a previously removed line instead of
-- silently creating a duplicate or leaving the financial composition absent.
create or replace function public.add_field_service_order_lpu_line(target_service_order_id uuid, target_lpu_item_id uuid, target_quantity numeric)
returns uuid language plpgsql security definer set search_path=public as $$
declare order_record public.service_orders%rowtype; item public.field_service_lpu_items%rowtype; line_id uuid;
begin
  select * into order_record from public.service_orders where id=target_service_order_id for update;
  if order_record.id is null or not public.has_organization_role(order_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'LPU_NOT_AUTHORIZED'; end if;
  if order_record.status not in ('COMPLETED','VALIDATED') then raise exception 'LPU_INVALID_ORDER_STATE'; end if;
  if target_quantity is null or target_quantity <= 0 or target_quantity > 100000 then raise exception 'LPU_INVALID_QUANTITY'; end if;
  select * into item from public.field_service_lpu_items where id=target_lpu_item_id and organization_id=order_record.organization_id and active and valid_from <= current_date and (valid_until is null or valid_until >= current_date);
  if item.id is null then raise exception 'LPU_ITEM_NOT_FOUND'; end if;
  insert into public.field_service_order_lpu_lines(organization_id,service_order_id,lpu_item_id,lpu_code,description,unit,quantity,original_quantity,unit_price,created_by)
  values(order_record.organization_id,order_record.id,item.id,item.code,item.description,item.unit,target_quantity,target_quantity,item.unit_price,auth.uid())
  on conflict (service_order_id,lpu_code) do update set quantity=excluded.quantity, original_quantity=coalesce(public.field_service_order_lpu_lines.original_quantity,excluded.quantity), active=true, removed_at=null, removed_by=null, removal_reason=null, lpu_item_id=excluded.lpu_item_id, description=excluded.description, unit=excluded.unit, unit_price=excluded.unit_price
  returning id into line_id;
  return line_id;
end; $$;
revoke all on function public.add_field_service_order_lpu_line(uuid,uuid,numeric) from public;
grant execute on function public.add_field_service_order_lpu_line(uuid,uuid,numeric) to authenticated;
