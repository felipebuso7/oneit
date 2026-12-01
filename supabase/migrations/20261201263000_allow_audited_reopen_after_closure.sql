-- Allows a manager to return an approved field-service OS for correction even
-- after administrative closure. The closure row is removed only inside this
-- transaction; all operational evidence and the RTO snapshot remain intact.
create or replace function public.reopen_field_service_review(target_queue_id uuid, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare
  item public.field_service_review_queue%rowtype;
  order_record public.service_orders%rowtype;
  ticket_record public.tickets%rowtype;
  closure_record public.field_service_ticket_closures%rowtype;
begin
  select * into item from public.field_service_review_queue
    where id = target_queue_id for update;
  if item.id is null then raise exception 'FIELD_REOPEN_NOT_FOUND'; end if;
  if item.status <> 'APPROVED' then raise exception 'FIELD_REOPEN_INVALID_STATE'; end if;
  if not public.has_organization_role(item.organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[])
    or not exists (select 1 from public.user_profiles where id = auth.uid() and active) then
    raise exception 'FIELD_REVIEW_NOT_AUTHORIZED';
  end if;
  if target_reason is null or length(trim(target_reason)) not between 3 and 500 then
    raise exception 'FIELD_REOPEN_REASON_REQUIRED';
  end if;

  select * into order_record from public.service_orders
    where id = item.service_order_id and organization_id = item.organization_id for update;
  if order_record.id is null or order_record.status not in ('VALIDATED','COMPLETED') then
    raise exception 'FIELD_REOPEN_ORDER_INVALID_STATE';
  end if;
  select * into ticket_record from public.tickets where id = order_record.ticket_id for update;

  select * into closure_record from public.field_service_ticket_closures
    where service_order_id = order_record.id for update;
  if closure_record.id is not null then
    insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, after_value, source)
      values (item.organization_id, auth.uid(), 'FIELD_SERVICE_CLOSURE_REOPENED_FOR_CORRECTION', 'ticket', ticket_record.id,
        jsonb_build_object('closure_id', closure_record.id, 'reason', trim(target_reason)), 'WEB');
    delete from public.field_service_ticket_closures where id = closure_record.id;
    update public.tickets
      set administrative_status = 'REPORT_GENERATED', closed_at = null, version = version + 1
      where id = ticket_record.id;
  end if;

  update public.field_service_review_queue
    set status = 'PENDING', reviewer_id = null,
        review_reason = concat('Reaberta: ', trim(target_reason)), reviewed_at = null
    where id = item.id;
  update public.service_orders
    set status = 'COMPLETED', updated_by = auth.uid(), updated_at = clock_timestamp()
    where id = order_record.id;
  update public.field_service_rto_reports
    set storage_path = null, sha256 = null
    where service_order_id = order_record.id;

  insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, after_value, source)
    values (item.organization_id, auth.uid(), 'FIELD_SERVICE_REOPENED_FOR_CORRECTION', 'service_order', order_record.id,
      jsonb_build_object('queue_id', item.id, 'reason', trim(target_reason), 'rto_preserved', true, 'closure_reopened', closure_record.id is not null), 'WEB');
end; $$;
revoke all on function public.reopen_field_service_review(uuid,text) from public;
grant execute on function public.reopen_field_service_review(uuid,text) to authenticated;
