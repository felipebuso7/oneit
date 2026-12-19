-- Auditoria DBA: reforça isolamento por organização nas relações que antes
-- dependiam apenas da aplicação para manter os vínculos consistentes.
create or replace function public.assert_field_service_organization_integrity()
returns trigger language plpgsql security definer set search_path=public as $$
declare parent_org uuid;
begin
  if tg_table_name = 'field_service_polos' then
    select organization_id into parent_org from public.field_service_companies where id = new.company_id;
    if parent_org is null or parent_org <> new.organization_id then raise exception 'FIELD_SERVICE_CROSS_ORGANIZATION_REFERENCE'; end if;
  elsif tg_table_name = 'field_service_route_stops' then
    select organization_id into parent_org from public.field_service_routes where id = new.route_id;
    if parent_org is null or parent_org <> new.organization_id then raise exception 'FIELD_ROUTE_ORGANIZATION_MISMATCH'; end if;
    select organization_id into parent_org from public.service_orders where id = new.service_order_id;
    if parent_org is null or parent_org <> new.organization_id then raise exception 'FIELD_STOP_ORDER_ORGANIZATION_MISMATCH'; end if;
  elsif tg_table_name = 'service_order_partner_accesses' then
    select organization_id into parent_org from public.service_orders where id = new.service_order_id;
    if parent_org is null or parent_org <> new.organization_id then raise exception 'PARTNER_ACCESS_ORDER_ORGANIZATION_MISMATCH'; end if;
    if new.supplier_id is not null then
      select organization_id into parent_org from public.suppliers where id = new.supplier_id;
      if parent_org is null or parent_org <> new.organization_id then raise exception 'PARTNER_ACCESS_SUPPLIER_ORGANIZATION_MISMATCH'; end if;
    end if;
  elsif tg_table_name = 'service_order_partner_submissions' then
    if new.partner_access_id is null then
      select organization_id into parent_org from public.service_orders where id=new.manual_order_id;
    else
      select organization_id into parent_org from public.service_order_partner_accesses where id = new.partner_access_id;
    end if;
    if parent_org is null or parent_org <> new.organization_id then raise exception 'PARTNER_SUBMISSION_ORGANIZATION_MISMATCH'; end if;
  end if;
  return new;
end; $$;

create or replace function public.submit_manual_field_completion(
  target_ticket_id uuid, expected_version integer, target_order_id uuid,
  target_finished_at timestamptz, target_details jsonb, target_materials jsonb, target_evidence jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare
  ticket public.tickets%rowtype;
  os public.service_orders%rowtype;
  actor uuid := auth.uid();
  submission_id uuid;
  item jsonb;
  catalog public.field_service_lpu_items%rowtype;
  qty numeric;
  report text;
  signer text;
  signature_png text := target_details->>'signatureDataUrl';
  signer_role text := target_details->>'signerRole';
  refusal text := trim(target_details->>'noCustomerReason');
  evidence jsonb := '[]'::jsonb;
begin
  select * into ticket from public.tickets where id=target_ticket_id for update;
  if ticket.id is null or not public.has_ticket_management_role(ticket.organization_id)
    or not exists (select 1 from public.user_profiles where id=actor and active)
    then raise exception 'MANUAL_NOT_AUTHORIZED'; end if;
  select * into os from public.service_orders
    where id=target_order_id and ticket_id=ticket.id and organization_id=ticket.organization_id for update;
  if os.id is null then raise exception 'MANUAL_INVALID_ORDER'; end if;
  if ticket.version is distinct from expected_version then raise exception 'MANUAL_VERSION_CONFLICT'; end if;
  if ticket.administrative_status='CLOSED' or ticket.operational_status in ('CANCELLED','TECHNICALLY_COMPLETED')
    or os.status not in ('DISPATCHED','TRAVELING','CHECKED_IN','IN_SERVICE')
    or exists (select 1 from public.field_service_rto_reports where service_order_id=os.id)
    then raise exception 'MANUAL_INVALID_STATE'; end if;
  if target_finished_at is null or target_finished_at > clock_timestamp()
    or target_finished_at < greatest(ticket.opened_at, os.checked_in_at, os.dispatched_at)
    or (os.checked_out_at is not null and os.checked_out_at <> target_finished_at)
    then raise exception 'MANUAL_INVALID_TIME'; end if;
  if signer_role is null or signer_role not in ('CUSTOMER','TECHNICIAN')
    or signature_png is null or length(signature_png)>262144
    or signature_png !~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$'
    then raise exception 'MANUAL_INVALID_SIGNATURE'; end if;
  if signer_role='TECHNICIAN' then
    select full_name into signer from public.technicians where id=os.technician_id and organization_id=ticket.organization_id;
    if signer is null or coalesce(length(refusal),0) not between 5 and 500
      then raise exception 'MANUAL_TECHNICIAN_REQUIRED'; end if;
    signer := 'Técnico responsável: ' || left(signer,135);
  else
    signer := trim(target_details->>'signerName');
    if coalesce(length(signer),0) not between 2 and 140 then raise exception 'MANUAL_INVALID_SIGNATURE'; end if;
    signer := 'Solicitante: ' || signer;
    refusal := null;
  end if;
  target_details := (target_details - 'signatureDataUrl') || jsonb_build_object(
    'signerName',signer,'customerConfirmation',signer,'noCustomerReason',refusal);
  if jsonb_typeof(target_details) is distinct from 'object'
    or coalesce(length(btrim(target_details->>'result')),0) not between 3 and 300
    or coalesce(length(btrim(target_details->>'execution')),0) not between 10 and 4000
    or coalesce(length(btrim(target_details->>'reason')),0) not between 10 and 2000
    or coalesce(length(btrim(target_details->>'customerConfirmation')),0) not between 3 and 300
    or coalesce(target_details->>'returnRequired','') not in ('yes','no')
    or target_details->>'finalStatus' is distinct from 'TECHNICALLY_COMPLETED'
    or octet_length(target_details::text) > 24000 then raise exception 'MANUAL_INVALID_DETAILS'; end if;
  report := concat_ws(E'\n\n', 'Resultado: ' || (target_details->>'result'),
    'Execução: ' || (target_details->>'execution'), 'Causa: ' || nullif(target_details->>'cause',''),
    'Solução: ' || nullif(target_details->>'solution',''), 'Observações: ' || nullif(target_details->>'notes',''),
    'Pendências: ' || nullif(target_details->>'pending',''),
    'Retorno necessário: ' || case when target_details->>'returnRequired'='yes' then 'Sim' else 'Não' end,
    'Assinatura: ' || signer, 'Sem aceite do solicitante: ' || refusal);
  if length(report) > 10000 then raise exception 'MANUAL_INVALID_DETAILS'; end if;
  if jsonb_typeof(target_materials) is distinct from 'array' or jsonb_array_length(target_materials)>30
    or jsonb_typeof(target_evidence) is distinct from 'array' or jsonb_array_length(target_evidence)>8
    then raise exception 'MANUAL_INVALID_DETAILS'; end if;

  for item in select value from jsonb_array_elements(target_materials) loop
    if coalesce(item->>'quantity','') !~ '^[0-9]+(\.[0-9]{1,3})?$' then raise exception 'MANUAL_INVALID_MATERIAL'; end if;
    qty := (item->>'quantity')::numeric;
    select * into catalog from public.field_service_lpu_items
      where id=(item->>'id')::uuid and organization_id=ticket.organization_id and kind='material' and active
      and valid_from<=current_date and (valid_until is null or valid_until>=current_date);
    if catalog.id is null or qty<=0 or qty>100000 or catalog.unit is distinct from item->>'unit'
      then raise exception 'MANUAL_INVALID_MATERIAL'; end if;
    insert into public.service_order_material_usages
      (organization_id,service_order_id,lpu_item_id,material_code,material_name,unit,quantity,unit_price)
      values(ticket.organization_id,os.id,catalog.id,catalog.code,catalog.description,catalog.unit,qty,catalog.unit_price);
  end loop;

  for item in select value from jsonb_array_elements(target_evidence) loop
    if (item->>'storagePath') not like ('manual/' || actor || '/' || os.id || '/%')
      or not exists (select 1 from storage.objects
        where bucket_id='ticket-evidences' and name=item->>'storagePath' and owner_id=actor::text
          and metadata->>'mimetype'=item->>'mimeType'
          and metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
          and (metadata->>'size')::bigint between 1 and 4194304)
      or exists (select 1 from jsonb_array_elements(evidence) e where e->>'storagePath'=item->>'storagePath')
      then raise exception 'MANUAL_INVALID_EVIDENCE'; end if;
    evidence := evidence || jsonb_build_array(jsonb_build_object('storagePath', item->>'storagePath',
      'name', left(item->>'name',255), 'mimeType', item->>'mimeType', 'capturedAt', clock_timestamp(), 'uploadedBy', actor));
  end loop;

  insert into public.service_order_partner_submissions
    (organization_id,manual_order_id,manual_actor_id,manual_details,customer_signature_name,customer_signature_data_url,execution_report,evidence,submitted_at,checked_out_at)
    values(ticket.organization_id,os.id,actor,target_details,signer,signature_png,report,evidence,clock_timestamp(),target_finished_at)
    returning id into submission_id;
  update public.service_orders set status='COMPLETED', checked_out_at=coalesce(checked_out_at,target_finished_at),
    completed_at=coalesce(completed_at,target_finished_at),updated_by=actor where id=os.id;
  update public.tickets set operational_status='TECHNICALLY_COMPLETED',administrative_status='AWAITING_REVIEW' where id=ticket.id;
  insert into public.service_order_events(service_order_id,organization_id,event_type,actor_id,details)
    values(os.id,ticket.organization_id,'COMPLETED',actor,jsonb_build_object('source','MANUAL','submission_id',submission_id,'finished_at',target_finished_at));
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value)
    values(ticket.organization_id,actor,'MANUAL_FIELD_COMPLETION','ticket',ticket.id,
      jsonb_build_object('submission_id',submission_id,'order_id',os.id,'signer_role',signer_role,'reason',target_details->>'reason','materials',target_materials));
  update public.ticket_status_history set reason=target_details->>'reason'
    where ticket_id=ticket.id and organization_id=ticket.organization_id and actor_id=actor
      and dimension='OPERATIONAL' and next_status='TECHNICALLY_COMPLETED' and created_at=transaction_timestamp();
  return submission_id;
end;
$$;
revoke all on function public.submit_manual_field_completion(uuid,integer,uuid,timestamptz,jsonb,jsonb,jsonb) from public;
grant execute on function public.submit_manual_field_completion(uuid,integer,uuid,timestamptz,jsonb,jsonb,jsonb) to authenticated;
