-- Keep checkout limited to the essential state transition. Existing
-- submission/evidence rows are preserved; ancillary inserts cannot block it.
create or replace function public.complete_partner_service_order_checkout(target_token text, target_code text)
returns void language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype; order_record public.service_orders%rowtype; submission_id uuid;
begin
  access_record := public.assert_partner_access(target_token, target_code);
  select * into order_record from public.service_orders where id=access_record.service_order_id for update;
  if order_record.id is null then raise exception 'PARTNER_ORDER_NOT_FOUND'; end if;
  if order_record.status='COMPLETED' then return; end if;
  if order_record.status <> 'IN_SERVICE' then raise exception 'PARTNER_EVENT_INVALID_STATE'; end if;
  select s.id into submission_id from public.service_order_partner_submissions s
   where s.partner_access_id=access_record.id and s.submitted_at is not null
   order by s.submitted_at desc limit 1;
  if submission_id is null then raise exception 'PARTNER_SUBMISSION_REQUIRED'; end if;
  update public.service_orders set status='COMPLETED', checked_out_at=coalesce(checked_out_at,clock_timestamp()), completed_at=coalesce(completed_at,clock_timestamp()), updated_by=null where id=order_record.id;
  insert into public.service_order_events(service_order_id,organization_id,event_type,actor_id,details)
    values(order_record.id,order_record.organization_id,'CHECK_OUT',null,jsonb_build_object('source','PARTNER_ACCESS','submission_id',submission_id,'location_required',false));
  insert into public.service_order_events(service_order_id,organization_id,event_type,actor_id,details)
    values(order_record.id,order_record.organization_id,'COMPLETED',null,jsonb_build_object('source','PARTNER_ACCESS','submission_id',submission_id));
end;
$$;
revoke all on function public.complete_partner_service_order_checkout(text,text) from public;
grant execute on function public.complete_partner_service_order_checkout(text,text) to anon;
