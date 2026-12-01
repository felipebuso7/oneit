-- Mantém o link reconhecível após o encerramento, somente para informar o
-- técnico. Nenhuma ação operacional é liberada em estado terminal.
create or replace function public.assert_partner_access(target_token text,target_code text)
returns public.service_order_partner_accesses
language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype; order_status text;
begin
  select * into access_record from public.service_order_partner_accesses where token_hash=encode(sha256(convert_to(target_token,'UTF8')),'hex') for update;
  if access_record.id is null then raise exception 'PARTNER_ACCESS_INVALID'; end if;
  if access_record.access_code_hash <> encode(sha256(convert_to(target_code,'UTF8')),'hex') then
    update public.service_order_partner_accesses set validation_count=validation_count+1 where id=access_record.id;
    raise exception 'PARTNER_ACCESS_INVALID';
  end if;
  select status into order_status from public.service_orders where id=access_record.service_order_id for share;
  if order_status is null then raise exception 'PARTNER_ACCESS_INVALID'; end if;
  if order_status in ('COMPLETED','VALIDATED','CANCELLED') then raise exception 'PARTNER_ACCESS_CLOSED'; end if;
  if access_record.revoked_at is not null then raise exception 'PARTNER_ACCESS_EXPIRED'; end if;
  if access_record.validation_count >= 5 then raise exception 'PARTNER_ACCESS_LOCKED'; end if;
  update public.service_order_partner_accesses set last_validated_at=clock_timestamp() where id=access_record.id;
  return access_record;
end; $$;
revoke all on function public.assert_partner_access(text,text) from public;
grant execute on function public.assert_partner_access(text,text) to anon;
