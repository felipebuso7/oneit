-- Recover each draft field independently. A checkout retry may create a
-- submission row with no location/evidence, which must never hide the last
-- valid report, evidence or signature from the technician.
create or replace function public.get_partner_service_order_draft(target_token text, target_code text)
returns table(execution_report text, evidence jsonb, customer_signature_name text, customer_signature_data_url text)
language plpgsql security definer set search_path=public as $$
declare access_record public.service_order_partner_accesses%rowtype;
begin
  access_record := public.assert_partner_access(target_token, target_code);
  return query
    select
      (select s.execution_report from public.service_order_partner_submissions s where s.partner_access_id=access_record.id and nullif(trim(s.execution_report),'') is not null order by coalesce(s.submitted_at,s.created_at) desc limit 1),
      coalesce((select s.evidence from public.service_order_partner_submissions s where s.partner_access_id=access_record.id and jsonb_array_length(coalesce(s.evidence,'[]'::jsonb)) > 0 order by coalesce(s.submitted_at,s.checked_out_at,s.checked_in_at,s.created_at) desc limit 1), '[]'::jsonb),
      (select s.customer_signature_name from public.service_order_partner_submissions s where s.partner_access_id=access_record.id and nullif(trim(s.customer_signature_name),'') is not null order by coalesce(s.submitted_at,s.created_at) desc limit 1),
      (select s.customer_signature_data_url from public.service_order_partner_submissions s where s.partner_access_id=access_record.id and s.customer_signature_data_url is not null order by coalesce(s.submitted_at,s.created_at) desc limit 1);
end;
$$;
revoke all on function public.get_partner_service_order_draft(text,text) from public;
grant execute on function public.get_partner_service_order_draft(text,text) to anon;
