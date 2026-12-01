alter table public.service_order_material_usages
  add column if not exists manager_status text not null default 'PENDING'
    check (manager_status in ('PENDING','ADJUSTED','REJECTED')),
  add column if not exists approved_quantity numeric(12,3)
    check (approved_quantity is null or (approved_quantity > 0 and approved_quantity <= 100000)),
  add column if not exists manager_reason text,
  add column if not exists reviewed_by uuid references public.user_profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

create index if not exists service_order_material_usages_review_idx
  on public.service_order_material_usages(service_order_id, manager_status);

create table if not exists public.service_order_material_review_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  service_order_id uuid not null references public.service_orders(id) on delete restrict,
  material_usage_id uuid not null references public.service_order_material_usages(id) on delete restrict,
  action text not null check (action in ('ADJUSTED','REJECTED')),
  previous_quantity numeric(12,3) not null,
  new_quantity numeric(12,3),
  reason text not null,
  actor_id uuid references public.user_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.service_order_material_review_revisions enable row level security;
create policy "members read material review revisions"
  on public.service_order_material_review_revisions for select to authenticated
  using (public.is_organization_member(organization_id));

create or replace function public.review_service_order_material_usage(
  target_usage_id uuid,
  target_action text,
  target_quantity numeric default null,
  target_reason text default null
)
returns void language plpgsql security definer set search_path=public as $$
declare
  usage_record public.service_order_material_usages%rowtype;
  order_record public.service_orders%rowtype;
  reason_value text := nullif(trim(target_reason), '');
  new_quantity numeric;
begin
  select * into usage_record from public.service_order_material_usages where id=target_usage_id for update;
  if usage_record.id is null then raise exception 'MATERIAL_USAGE_NOT_FOUND'; end if;
  if not public.has_organization_role(usage_record.organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then
    raise exception 'MATERIAL_REVIEW_NOT_AUTHORIZED';
  end if;
  select * into order_record from public.service_orders where id=usage_record.service_order_id for update;
  if order_record.id is null or order_record.status not in ('COMPLETED','VALIDATED') then
    raise exception 'MATERIAL_REVIEW_INVALID_STATE';
  end if;
  if reason_value is null or length(reason_value) < 3 or length(reason_value) > 500 then
    raise exception 'MATERIAL_REVIEW_REASON_REQUIRED';
  end if;
  if target_action = 'ADJUST' then
    new_quantity := target_quantity;
    if new_quantity is null or new_quantity <= 0 or new_quantity > 100000 then raise exception 'MATERIAL_REVIEW_INVALID_QUANTITY'; end if;
    update public.service_order_material_usages
      set manager_status='ADJUSTED', approved_quantity=new_quantity, manager_reason=reason_value,
          reviewed_by=auth.uid(), reviewed_at=clock_timestamp()
      where id=usage_record.id;
    update public.field_service_order_lpu_lines
      set quantity=new_quantity
      where service_order_id=usage_record.service_order_id
        and lpu_item_id=usage_record.lpu_item_id and active=true;
    insert into public.service_order_material_review_revisions
      (organization_id,service_order_id,material_usage_id,action,previous_quantity,new_quantity,reason,actor_id)
      values(usage_record.organization_id,usage_record.service_order_id,usage_record.id,'ADJUSTED',usage_record.quantity,new_quantity,reason_value,auth.uid());
  elsif target_action = 'REJECT' then
    update public.service_order_material_usages
      set manager_status='REJECTED', approved_quantity=null, manager_reason=reason_value,
          reviewed_by=auth.uid(), reviewed_at=clock_timestamp()
      where id=usage_record.id;
    update public.field_service_order_lpu_lines
      set active=false, removed_at=clock_timestamp(), removed_by=auth.uid(), removal_reason=reason_value
      where service_order_id=usage_record.service_order_id
        and lpu_item_id=usage_record.lpu_item_id and active=true;
    insert into public.service_order_material_review_revisions
      (organization_id,service_order_id,material_usage_id,action,previous_quantity,new_quantity,reason,actor_id)
      values(usage_record.organization_id,usage_record.service_order_id,usage_record.id,'REJECTED',usage_record.quantity,null,reason_value,auth.uid());
  else
    raise exception 'MATERIAL_REVIEW_INVALID_ACTION';
  end if;
end;
$$;
revoke all on function public.review_service_order_material_usage(uuid,text,numeric,text) from public;
grant execute on function public.review_service_order_material_usage(uuid,text,numeric,text) to authenticated;

-- A rejected technician material can never be re-added to the billable composition.
create or replace function public.add_field_service_order_lpu_line(target_service_order_id uuid, target_lpu_item_id uuid, target_quantity numeric)
returns uuid language plpgsql security definer set search_path=public as $$
declare order_record public.service_orders%rowtype; item public.field_service_lpu_items%rowtype; line_id uuid;
begin
  select * into order_record from public.service_orders where id=target_service_order_id for update;
  if order_record.id is null or not public.has_organization_role(order_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'LPU_NOT_AUTHORIZED'; end if;
  if order_record.status not in ('COMPLETED','VALIDATED') then raise exception 'LPU_INVALID_ORDER_STATE'; end if;
  if target_quantity is null or target_quantity <= 0 or target_quantity > 100000 then raise exception 'LPU_INVALID_QUANTITY'; end if;
  if exists (select 1 from public.service_order_material_usages u where u.service_order_id=order_record.id and u.lpu_item_id=target_lpu_item_id and u.manager_status='REJECTED') then raise exception 'LPU_MATERIAL_REJECTED'; end if;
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
