-- Links de atendimento acompanham o ciclo de vida da OS.
-- O vencimento temporal deixa de revogar acessos operacionais ativos;
-- revogação explícita, substituição do técnico e estados terminais continuam bloqueando.

alter table public.service_order_partner_accesses
  alter column expires_at set default 'infinity'::timestamptz;

create or replace function public.assert_partner_access(target_token text,target_code text)
returns public.service_order_partner_accesses
language plpgsql security definer set search_path=public as $$
declare
  access_record public.service_order_partner_accesses%rowtype;
  order_status text;
begin
  select * into access_record
    from public.service_order_partner_accesses
   where token_hash=encode(sha256(convert_to(target_token, 'UTF8')),'hex')
   for update;
  if access_record.id is null then raise exception 'PARTNER_ACCESS_INVALID'; end if;
  select status into order_status from public.service_orders where id=access_record.service_order_id for share;
  if order_status is null then raise exception 'PARTNER_ACCESS_INVALID'; end if;
  if access_record.revoked_at is not null
     or order_status in ('COMPLETED','VALIDATED','CANCELLED') then
    raise exception 'PARTNER_ACCESS_EXPIRED';
  end if;
  if access_record.validation_count >= 5 then raise exception 'PARTNER_ACCESS_LOCKED'; end if;
  if access_record.access_code_hash <> encode(sha256(convert_to(target_code, 'UTF8')),'hex') then
    update public.service_order_partner_accesses
       set validation_count=validation_count+1
     where id=access_record.id;
    raise exception 'PARTNER_ACCESS_INVALID';
  end if;
  update public.service_order_partner_accesses set last_validated_at=clock_timestamp() where id=access_record.id;
  return access_record;
end; $$;

create or replace function public.create_service_order_partner_access(target_service_order_id uuid,target_supplier_id uuid default null,target_valid_for_minutes integer default 480)
returns table(access_id uuid,access_token text,access_code text)
language plpgsql security definer set search_path=public as $$
declare order_record public.service_orders%rowtype; raw_token text; raw_code text;
begin
  select * into order_record from public.service_orders where id=target_service_order_id for update;
  if order_record.id is null or not public.has_organization_role(order_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER','DISPATCHER']::public.platform_role[]) then raise exception 'PARTNER_ACCESS_NOT_AUTHORIZED'; end if;
  if order_record.status in('COMPLETED','VALIDATED','CANCELLED') then raise exception 'PARTNER_ACCESS_INVALID_ORDER_STATE'; end if;
  if target_valid_for_minutes < 15 then raise exception 'PARTNER_ACCESS_INVALID_EXPIRY'; end if;
  update public.service_order_partner_accesses set revoked_at=clock_timestamp() where service_order_id=order_record.id and revoked_at is null;
  raw_token:=encode(extensions.gen_random_bytes(24),'hex'); raw_code:=lpad((floor(random()*1000000))::text,6,'0');
  insert into public.service_order_partner_accesses(organization_id,service_order_id,supplier_id,token_hash,access_code_hash,expires_at,created_by)
  values(order_record.organization_id,order_record.id,target_supplier_id,encode(sha256(convert_to(raw_token,'UTF8')),'hex'),encode(sha256(convert_to(raw_code,'UTF8')),'hex'),'infinity'::timestamptz,auth.uid()) returning id into access_id;
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source)
  values(order_record.organization_id,auth.uid(),'SERVICE_ORDER_PARTNER_ACCESS_CREATED','service_order_partner_access',access_id,jsonb_build_object('service_order_id',order_record.id,'validity','ORDER_LIFECYCLE'),'WEB');
  access_token:=raw_token; access_code:=raw_code; return next;
end; $$;

revoke all on function public.assert_partner_access(text,text) from public;
grant execute on function public.assert_partner_access(text,text) to anon;
revoke all on function public.create_service_order_partner_access(uuid,uuid,integer) from public;
grant execute on function public.create_service_order_partner_access(uuid,uuid,integer) to authenticated;
