create or replace function public.populate_rto_servicenow_reference()
returns trigger language plpgsql security definer set search_path = public as $$
declare reference text;
begin
  select servicenow_number into reference from public.tickets where id = new.ticket_id;
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb) || jsonb_build_object('servicenow_number', nullif(reference, ''));
  return new;
end; $$;
drop trigger if exists populate_rto_servicenow_reference on public.field_service_rto_reports;
create trigger populate_rto_servicenow_reference before insert on public.field_service_rto_reports
for each row execute function public.populate_rto_servicenow_reference();
