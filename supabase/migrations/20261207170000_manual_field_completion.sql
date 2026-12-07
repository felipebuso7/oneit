-- Manager submissions use the same validation queue and RTO input as field submissions.
alter table public.service_order_partner_submissions
  alter column partner_access_id drop not null,
  add column manual_order_id uuid references public.service_orders(id),
  add column manual_actor_id uuid references public.user_profiles(id),
  add column manual_details jsonb,
  add constraint execution_submission_source check (
    (partner_access_id is not null and manual_order_id is null)
    or (partner_access_id is null and manual_order_id is not null and manual_actor_id is not null)
  );

create unique index one_manual_submission_per_order
  on public.service_order_partner_submissions(manual_order_id) where manual_order_id is not null;

create policy "managers upload manual order evidence" on storage.objects for insert to authenticated
with check (
  bucket_id = 'ticket-evidences' and (storage.foldername(name))[1] = 'manual'
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1 from public.service_orders so
    where so.id::text = (storage.foldername(name))[3]
      and so.status in ('DISPATCHED', 'TRAVELING', 'CHECKED_IN', 'IN_SERVICE')
      and public.has_ticket_management_role(so.organization_id)
  )
);

-- Impede associar à fila uma submissão pertencente a outra OS.
create or replace function public.validate_field_service_review_org_integrity()
returns trigger language plpgsql security definer set search_path = public as $$
declare order_org uuid; ticket_org uuid; submission_order uuid;
begin
  select organization_id into order_org from public.service_orders where id = new.service_order_id;
  select organization_id into ticket_org from public.tickets where id = new.ticket_id;
  if new.submission_id is not null then
    select coalesce(ps.manual_order_id, pa.service_order_id) into submission_order
      from public.service_order_partner_submissions ps
      left join public.service_order_partner_accesses pa on pa.id = ps.partner_access_id
      where ps.id = new.submission_id and ps.organization_id = new.organization_id;
  end if;
  if order_org is null or ticket_org is null or order_org <> new.organization_id or ticket_org <> new.organization_id
    or (new.submission_id is not null and submission_order is distinct from new.service_order_id) then
    raise exception 'FIELD_REVIEW_ORGANIZATION_MISMATCH';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_field_service_review_org_integrity() from public;

create or replace function public.enqueue_completed_field_service_order()
returns trigger language plpgsql security definer set search_path=public as $$
declare latest_submission uuid;
begin
  if new.status='COMPLETED' and old.status is distinct from new.status then
    select s.id into latest_submission
      from public.service_order_partner_submissions as s
      left join public.service_order_partner_accesses as a on a.id=s.partner_access_id
     where (a.service_order_id=new.id or s.manual_order_id=new.id) and s.submitted_at is not null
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

create function public.submit_manual_field_completion(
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
    'Confirmação do cliente: ' || (target_details->>'customerConfirmation'));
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
    (organization_id,manual_order_id,manual_actor_id,manual_details,execution_report,evidence,submitted_at,checked_out_at)
    values(ticket.organization_id,os.id,actor,target_details,report,evidence,clock_timestamp(),target_finished_at)
    returning id into submission_id;
  update public.service_orders set status='COMPLETED', checked_out_at=coalesce(checked_out_at,target_finished_at),
    completed_at=coalesce(completed_at,target_finished_at),updated_by=actor where id=os.id;
  update public.tickets set operational_status='TECHNICALLY_COMPLETED',administrative_status='AWAITING_REVIEW' where id=ticket.id;
  insert into public.service_order_events(service_order_id,organization_id,event_type,actor_id,details)
    values(os.id,ticket.organization_id,'COMPLETED',actor,jsonb_build_object('source','MANUAL','submission_id',submission_id,'finished_at',target_finished_at));
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value)
    values(ticket.organization_id,actor,'MANUAL_FIELD_COMPLETION','ticket',ticket.id,
      jsonb_build_object('submission_id',submission_id,'order_id',os.id,'reason',target_details->>'reason','materials',target_materials));
  update public.ticket_status_history set reason=target_details->>'reason'
    where ticket_id=ticket.id and organization_id=ticket.organization_id and actor_id=actor
      and dimension='OPERATIONAL' and next_status='TECHNICALLY_COMPLETED' and created_at=transaction_timestamp();
  return submission_id;
end;
$$;
revoke all on function public.submit_manual_field_completion(uuid,integer,uuid,timestamptz,jsonb,jsonb,jsonb) from public;
grant execute on function public.submit_manual_field_completion(uuid,integer,uuid,timestamptz,jsonb,jsonb,jsonb) to authenticated;

create or replace function public.update_field_service_submission_report(target_submission_id uuid, target_report text, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare submission public.service_order_partner_submissions%rowtype; order_record public.service_orders%rowtype;
begin
  select * into submission from public.service_order_partner_submissions where id=target_submission_id for update;
  if submission.id is null then raise exception 'FIELD_REVIEW_SUBMISSION_NOT_FOUND'; end if;
  select * into order_record from public.service_orders where id=coalesce(submission.manual_order_id, (select service_order_id from public.service_order_partner_accesses where id=submission.partner_access_id)) for update;
  if order_record.id is null or not public.has_organization_role(order_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'FIELD_REVIEW_NOT_AUTHORIZED'; end if;
  if target_report is null or length(trim(target_report)) not between 10 and 10000 then raise exception 'FIELD_REVIEW_REPORT_INVALID'; end if;
  if target_reason is null or length(trim(target_reason)) not between 3 and 500 then raise exception 'FIELD_REVIEW_REPORT_REASON_REQUIRED'; end if;
  if submission.submitted_at is null then raise exception 'FIELD_REVIEW_SUBMISSION_NOT_READY'; end if;
  insert into public.field_service_submission_revisions(organization_id,service_order_id,submission_id,previous_report,revised_report,reason,actor_id) values(order_record.organization_id,order_record.id,submission.id,submission.execution_report,trim(target_report),trim(target_reason),auth.uid());
  update public.service_order_partner_submissions set execution_report=trim(target_report) where id=submission.id;
  insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_value,source) values(order_record.organization_id,auth.uid(),'FIELD_SERVICE_REPORT_REVISED','service_order_partner_submission',submission.id,jsonb_build_object('service_order_id',order_record.id,'reason',trim(target_reason)),'WEB');
end; $$;
revoke all on function public.update_field_service_submission_report(uuid,text,text) from public;
grant execute on function public.update_field_service_submission_report(uuid,text,text) to authenticated;
