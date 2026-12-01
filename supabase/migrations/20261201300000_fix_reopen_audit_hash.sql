-- audit_logs.event_hash is NOT NULL in production. Include it in the
-- administrative reopen audit so the state transition can commit atomically.
create or replace function public.reopen_field_service_review(target_queue_id uuid, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare item public.field_service_review_queue%rowtype; order_record public.service_orders%rowtype; audit_payload jsonb; hash_value text;
begin
  select * into item from public.field_service_review_queue where id=target_queue_id for update;
  if item.id is null then raise exception 'FIELD_REOPEN_NOT_FOUND'; end if;
  if item.status <> 'APPROVED' then raise exception 'FIELD_REOPEN_INVALID_STATE'; end if;
  if not public.has_organization_role(item.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) or not exists(select 1 from public.user_profiles where id=auth.uid() and active) then raise exception 'FIELD_REVIEW_NOT_AUTHORIZED'; end if;
  if target_reason is null or length(trim(target_reason)) not between 3 and 500 then raise exception 'FIELD_REOPEN_REASON_REQUIRED'; end if;
  select * into order_record from public.service_orders where id=item.service_order_id and organization_id=item.organization_id for update;
  if order_record.id is null or order_record.status not in ('VALIDATED','COMPLETED') then raise exception 'FIELD_REOPEN_ORDER_INVALID_STATE'; end if;
  audit_payload := jsonb_build_object('queue_id',item.id,'reason',trim(target_reason),'execution_preserved',true);
  hash_value := md5(concat_ws('|','FIELD_SERVICE_REOPENED_FOR_CORRECTION',order_record.id::text,audit_payload::text,clock_timestamp()::text));
  update public.field_service_review_queue set status='PENDING', reviewer_id=null, review_reason=concat('Reaberta: ',trim(target_reason)), reviewed_at=null where id=item.id;
  update public.service_orders set status='COMPLETED', updated_by=auth.uid(), updated_at=clock_timestamp() where id=order_record.id;
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source,outcome,reason,event_hash)
    values(item.organization_id,auth.uid(),'FIELD_SERVICE_REOPENED_FOR_CORRECTION','service_order',order_record.id,audit_payload,'WEB','SUCCEEDED',trim(target_reason),hash_value);
end;
$$;
revoke all on function public.reopen_field_service_review(uuid,text) from public;
grant execute on function public.reopen_field_service_review(uuid,text) to authenticated;
