-- Impede a cobrança definitiva da mesma OS em mais de um BM.
-- A trava é aditiva e atua no banco, inclusive em concorrência entre competências.
create or replace function public.prevent_closed_measurement_ticket_duplicate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Serializa tentativas simultâneas para o mesmo ticket antes da consulta.
  perform pg_advisory_xact_lock(hashtextextended(new.ticket_id::text, 0));

  if exists (
    select 1
      from public.measurement_sheet_lines existing_line
      join public.measurement_sheets existing_sheet
        on existing_sheet.id = existing_line.measurement_sheet_id
      join public.billing_periods existing_period
        on existing_period.id = existing_sheet.billing_period_id
     where existing_line.ticket_id = new.ticket_id
       and existing_period.status = 'CLOSED'
  ) then
    raise exception 'measurement_ticket_already_closed';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_closed_measurement_ticket_duplicate() from public, anon;

drop trigger if exists measurement_closed_ticket_guard on public.measurement_sheet_lines;
create trigger measurement_closed_ticket_guard
before insert on public.measurement_sheet_lines
for each row execute function public.prevent_closed_measurement_ticket_duplicate();
