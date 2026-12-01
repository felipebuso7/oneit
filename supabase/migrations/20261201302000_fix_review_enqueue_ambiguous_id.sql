-- Reopening updates the order to COMPLETED and fires this trigger. The join
-- contains two id columns; qualify the submission id to avoid SQLSTATE 42702.
create or replace function public.enqueue_completed_field_service_order()
returns trigger language plpgsql security definer set search_path=public as $$
declare latest_submission uuid;
begin
  if new.status='COMPLETED' and old.status is distinct from new.status then
    select s.id into latest_submission
      from public.service_order_partner_submissions as s
      join public.service_order_partner_accesses as a on a.id=s.partner_access_id
     where a.service_order_id=new.id and s.submitted_at is not null
     order by s.submitted_at desc, s.created_at desc limit 1;
    insert into public.field_service_review_queue(organization_id,service_order_id,ticket_id,submission_id)
      values(new.organization_id,new.id,new.ticket_id,latest_submission)
      on conflict(service_order_id) do update set
        submission_id=coalesce(excluded.submission_id,field_service_review_queue.submission_id),
        status=case when field_service_review_queue.status='RETURNED' then 'PENDING'::public.field_service_review_status else field_service_review_queue.status end,
        reviewer_id=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.reviewer_id end,
        review_reason=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.review_reason end,
        reviewed_at=case when field_service_review_queue.status='RETURNED' then null else field_service_review_queue.reviewed_at end;
  end if;
  return new;
end;
$$;
