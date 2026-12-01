-- Keep the technician's submitted execution as the correction baseline. A
-- checkout-only row must never replace that draft because it has no report,
-- signature, or evidence payload.
create or replace function public.get_partner_service_order_draft(target_token text, target_code text)
returns table(execution_report text, evidence jsonb, customer_signature_name text, customer_signature_data_url text)
language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype;
begin
  access_record := public.assert_partner_access(target_token, target_code);
  return query
    select submission.execution_report, coalesce(submission.evidence,'[]'::jsonb), submission.customer_signature_name, submission.customer_signature_data_url
    from public.service_order_partner_submissions submission
    where submission.partner_access_id=access_record.id
      and submission.submitted_at is not null
      and length(trim(coalesce(submission.execution_report,''))) >= 10
    order by submission.submitted_at desc, submission.created_at desc
    limit 1;
end; $$;
revoke all on function public.get_partner_service_order_draft(text,text) from public;
grant execute on function public.get_partner_service_order_draft(text,text) to anon;

create table if not exists public.field_service_submission_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  service_order_id uuid not null references public.service_orders(id) on delete restrict,
  submission_id uuid not null references public.service_order_partner_submissions(id) on delete restrict,
  previous_report text not null,
  revised_report text not null,
  reason text not null,
  actor_id uuid not null references public.user_profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.field_service_submission_revisions enable row level security;
create policy "managers read submission revisions" on public.field_service_submission_revisions for select to authenticated using (public.is_organization_member(organization_id));

create or replace function public.update_field_service_submission_report(target_submission_id uuid, target_report text, target_reason text)
returns void language plpgsql security definer set search_path=public as $$
declare submission public.service_order_partner_submissions%rowtype; order_record public.service_orders%rowtype;
begin
  select * into submission from public.service_order_partner_submissions where id=target_submission_id for update;
  if submission.id is null then raise exception 'FIELD_REVIEW_SUBMISSION_NOT_FOUND'; end if;
  select * into order_record from public.service_orders where id=(select service_order_id from public.service_order_partner_accesses where id=submission.partner_access_id) for update;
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
