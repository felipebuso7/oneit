-- Copy the reason already recorded by workflow RPCs to the ticket history.
create function public.record_ticket_workflow_reason()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  next_state text;
  workflow_reason text := nullif(btrim(new.after_value->>'reason'), '');
begin
  if workflow_reason is null then return new; end if;
  next_state := case new.action
    when 'TICKET_CANCELLED' then 'CANCELLED'
    when 'PENDING_STARTED' then new.after_value->>'status'
    when 'PENDING_RESOLVED' then new.after_value->>'resumed_status'
  end;
  update public.ticket_status_history
    set reason = workflow_reason
    where ticket_id = new.entity_id
      and organization_id = new.organization_id
      and actor_id = new.actor_id
      and dimension = 'OPERATIONAL'
      and next_status = next_state
      and created_at = transaction_timestamp()
      and reason is null;
  return new;
end;
$$;

revoke all on function public.record_ticket_workflow_reason() from public;
create trigger audit_ticket_workflow_reason after insert on public.audit_logs
for each row when (
  new.entity_type = 'ticket' and new.action in ('TICKET_CANCELLED', 'PENDING_STARTED', 'PENDING_RESOLVED')
) execute function public.record_ticket_workflow_reason();
