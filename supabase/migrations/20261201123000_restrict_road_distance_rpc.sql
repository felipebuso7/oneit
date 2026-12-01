-- Road-distance persistence is server-only. The partner token is intentionally
-- not sufficient to submit an arbitrary billable distance directly to PostgREST.
revoke all on function public.record_partner_road_distance(text,text,integer,text,text) from public;
revoke all on function public.record_partner_road_distance(text,text,integer,text,text) from anon;
grant execute on function public.record_partner_road_distance(text,text,integer,text,text) to service_role;
