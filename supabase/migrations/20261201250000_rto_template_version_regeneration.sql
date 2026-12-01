create or replace function public.prepare_field_service_rto_regeneration(target_report_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare report_record public.field_service_rto_reports%rowtype;
begin
  select * into report_record from public.field_service_rto_reports where id=target_report_id for update;
  if report_record.id is null then raise exception 'RTO_NOT_FOUND'; end if;
  if not public.has_organization_role(report_record.organization_id,array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[]) then raise exception 'RTO_NOT_AUTHORIZED'; end if;
  update public.field_service_rto_reports set storage_path=null, sha256=null where id=target_report_id;
end; $$;
revoke all on function public.prepare_field_service_rto_regeneration(uuid) from public;
grant execute on function public.prepare_field_service_rto_regeneration(uuid) to authenticated;
