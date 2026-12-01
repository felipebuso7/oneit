-- A completion row (checkout) is intentionally separate from the submitted
-- report row. Keep the review queue pointed at the report-bearing submission.
update public.field_service_review_queue q
set submission_id = (
  select s.id from public.service_order_partner_submissions s
  join public.service_order_partner_accesses a on a.id=s.partner_access_id
  where a.service_order_id=q.service_order_id and s.submitted_at is not null
  order by s.submitted_at desc, s.created_at desc limit 1
)
where exists (
  select 1 from public.service_order_partner_submissions s
  join public.service_order_partner_accesses a on a.id=s.partner_access_id
  where a.service_order_id=q.service_order_id and s.submitted_at is not null
);

create or replace function public.enqueue_completed_field_service_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare latest_submission uuid;
begin
  if new.status = 'COMPLETED' and old.status is distinct from new.status then
    select id into latest_submission from public.service_order_partner_submissions s
      join public.service_order_partner_accesses a on a.id=s.partner_access_id
      where a.service_order_id=new.id and s.submitted_at is not null
      order by s.submitted_at desc, s.created_at desc limit 1;
    insert into public.field_service_review_queue(organization_id,service_order_id,ticket_id,submission_id)
    values(new.organization_id,new.id,new.ticket_id,latest_submission)
    on conflict(service_order_id) do update set submission_id=coalesce(excluded.submission_id,field_service_review_queue.submission_id), status=case when field_service_review_queue.status='RETURNED' then 'PENDING'::public.field_service_review_status else field_service_review_queue.status end, reviewer_id=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.reviewer_id end, review_reason=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.review_reason end, reviewed_at=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.reviewed_at end;
  end if;
  return new;
end; $$;

-- Repair the reopen path so returning to correction cannot replace the report
-- pointer with the checkout-only row.
create or replace function public.reopen_field_service_review(target_queue_id uuid, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare item public.field_service_review_queue%rowtype; order_record public.service_orders%rowtype; report_id uuid; preserved_submission uuid;
begin
  select * into item from public.field_service_review_queue where id=target_queue_id for update;
  if item.id is null or item.status <> 'APPROVED' then raise exception 'FIELD_REOPEN_INVALID_STATE'; end if;
  if not public.has_organization_role(item.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'FIELD_REVIEW_NOT_AUTHORIZED'; end if;
  if target_reason is null or length(trim(target_reason)) not between 3 and 500 then raise exception 'FIELD_REOPEN_REASON_REQUIRED'; end if;
  select * into order_record from public.service_orders where id=item.service_order_id and organization_id=item.organization_id for update;
  if order_record.id is null or order_record.status <> 'VALIDATED' then raise exception 'FIELD_REOPEN_ORDER_INVALID_STATE'; end if;
  select s.id into preserved_submission from public.service_order_partner_submissions s join public.service_order_partner_accesses a on a.id=s.partner_access_id where a.service_order_id=order_record.id and s.submitted_at is not null order by s.submitted_at desc,s.created_at desc limit 1;
  update public.field_service_review_queue set status='PENDING',submission_id=coalesce(preserved_submission,submission_id),reviewer_id=null,review_reason=concat('Reaberta: ',trim(target_reason)),reviewed_at=null where id=item.id;
  update public.service_orders set status='COMPLETED',updated_by=auth.uid(),updated_at=clock_timestamp() where id=order_record.id;
  select id into report_id from public.field_service_rto_reports where service_order_id=order_record.id;
  if report_id is not null then delete from public.field_service_rto_reports where id=report_id; end if;
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source) values(item.organization_id,auth.uid(),'FIELD_SERVICE_REOPENED_FOR_CORRECTION','service_order',order_record.id,jsonb_build_object('queue_id',item.id,'reason',trim(target_reason),'previous_report_id',report_id),'WEB');
end; $$;
