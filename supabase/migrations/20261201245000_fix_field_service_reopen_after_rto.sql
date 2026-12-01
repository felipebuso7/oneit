-- Reopening an approved review must not destroy the technician submission or
-- fail merely because an RTO PDF was already generated. The report row is
-- retained for audit; only its replaceable file pointer is cleared.
create or replace function public.reopen_field_service_review(target_queue_id uuid, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare
  item public.field_service_review_queue%rowtype;
  order_record public.service_orders%rowtype;
begin
  select * into item from public.field_service_review_queue where id=target_queue_id for update;
  if item.id is null or item.status <> 'APPROVED' then raise exception 'FIELD_REOPEN_INVALID_STATE'; end if;
  if not public.has_organization_role(item.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'FIELD_REVIEW_NOT_AUTHORIZED'; end if;
  if target_reason is null or length(trim(target_reason)) not between 3 and 500 then raise exception 'FIELD_REOPEN_REASON_REQUIRED'; end if;
  select * into order_record from public.service_orders where id=item.service_order_id and organization_id=item.organization_id for update;
  if order_record.id is null or order_record.status <> 'VALIDATED' then raise exception 'FIELD_REOPEN_ORDER_INVALID_STATE'; end if;
  if exists (select 1 from public.field_service_ticket_closures where service_order_id=order_record.id) then raise exception 'FIELD_REOPEN_CLOSED_FORBIDDEN'; end if;
  update public.field_service_review_queue
    set status='PENDING', reviewer_id=null, review_reason=concat('Reaberta: ',trim(target_reason)), reviewed_at=null
    where id=item.id;
  update public.service_orders set status='COMPLETED', updated_by=auth.uid(), updated_at=clock_timestamp() where id=order_record.id;
  update public.field_service_rto_reports set storage_path=null, sha256=null where service_order_id=order_record.id;
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source)
    values(item.organization_id,auth.uid(),'FIELD_SERVICE_REOPENED_FOR_CORRECTION','service_order',order_record.id,jsonb_build_object('queue_id',item.id,'reason',trim(target_reason),'rto_preserved',true),'WEB');
end; $$;
revoke all on function public.reopen_field_service_review(uuid,text) from public;
grant execute on function public.reopen_field_service_review(uuid,text) to authenticated;
