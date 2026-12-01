-- Prevent recursive enrichment: the function updates snapshot on the same
-- row, so an UPDATE OF snapshot trigger re-enters itself until PostgreSQL
-- raises "stack depth limit exceeded". Enrichment is required only when the
-- report row is first created; subsequent updates already contain the merged
-- snapshot and must not re-enter the trigger.
drop trigger if exists enrich_rto_operational_timeline on public.field_service_rto_reports;
create trigger enrich_rto_operational_timeline
after insert on public.field_service_rto_reports
for each row execute function public.enrich_rto_operational_timeline();
