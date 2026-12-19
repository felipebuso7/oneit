// Standalone PostgreSQL regression. Run with @electric-sql/pglite on NODE_PATH. No external connection.
const fs=process.getBuiltinModule("fs"), assert=process.getBuiltinModule("assert/strict");
const {PGlite}=module.require('@electric-sql/pglite');
const sql=f=>fs.readFileSync('supabase/migrations/'+f+'.sql','utf8').replaceAll('\r','');
(async()=>{const db=new PGlite()
const [org,ticket,os,actor,material,other]=Array.from({length:6},()=>crypto.randomUUID())
await db.exec(`create schema auth;create schema storage;create role authenticated;
create function auth.uid() returns uuid language sql as $$select '${actor}'::uuid$$;
create function has_ticket_management_role(uuid) returns boolean language sql as $$select $1='${org}'::uuid$$;
create table tickets(id uuid primary key,organization_id uuid, version int, administrative_status text,operational_status text,opened_at timestamptz);
create table user_profiles(id uuid,active boolean);
create table technicians(id uuid,organization_id uuid,full_name text);
create table service_orders(id uuid primary key,organization_id uuid,ticket_id uuid,technician_id uuid,status text,checked_in_at timestamptz,dispatched_at timestamptz,checked_out_at timestamptz,completed_at timestamptz,updated_by uuid);
create table field_service_lpu_items(id uuid,organization_id uuid,kind text,active boolean,valid_from date,valid_until date,unit text,unit_price numeric,code text,description text);
create table service_order_material_usages(organization_id uuid,service_order_id uuid,lpu_item_id uuid,material_code text,material_name text,unit text,quantity numeric,unit_price numeric);
create table service_order_partner_accesses(id uuid,organization_id uuid,service_order_id uuid);
create type field_service_review_status as enum ('PENDING','RETURNED');
create table field_service_review_queue(organization_id uuid,service_order_id uuid unique,ticket_id uuid,submission_id uuid,status field_service_review_status default 'PENDING',reviewer_id uuid,review_reason text,reviewed_at timestamptz);
create table field_service_rto_reports(service_order_id uuid);
create table storage.objects(bucket_id text,name text,owner_id text,metadata jsonb);
create table service_order_partner_submissions(id uuid primary key default gen_random_uuid(),organization_id uuid,created_at timestamptz default now(),manual_order_id uuid unique,partner_access_id uuid,manual_actor_id uuid,manual_details jsonb,execution_report text,evidence jsonb,submitted_at timestamptz,checked_out_at timestamptz,customer_signature_name text,customer_signature_data_url text);
create table service_order_events(service_order_id uuid,organization_id uuid,event_type text,actor_id uuid,details jsonb);
create table audit_logs(organization_id uuid,actor_id uuid,action text,entity_type text,entity_id uuid,after_value jsonb);
create table ticket_status_history(ticket_id uuid,organization_id uuid,actor_id uuid,dimension text,next_status text,created_at timestamptz,reason text);
insert into tickets values('${ticket}','${org}',1,'OPEN','ASSIGNED',now()-interval '1 day');
insert into user_profiles values('${actor}',true);
insert into technicians values('${actor}','${org}','Tecnico');
insert into service_orders values('${os}','${org}','${ticket}','${actor}','DISPATCHED');
insert into field_service_lpu_items values('${material}','${org}','material',true,current_date,null,'metro',2,'MAT','Cabo');
insert into storage.objects values('ticket-evidences','manual/${actor}/${os}/photo','${actor}','{"mimetype":"image/png","size":300}');
`)
const old=sql('20261207170000_manual_field_completion');
await db.exec(sql('20261024100000_db_integrity_audit').split('end; $$;')[0]+'end; $$;'+
'create trigger partner_submission_org_integrity before insert or update on service_order_partner_submissions for each row execute function assert_field_service_organization_integrity();'+old.slice(old.indexOf('create or replace function public.validate_field_service_review_org_integrity'),old.indexOf('create or replace function public.update_field')))
await db.exec("create trigger service_orders_enqueue_review after update on service_orders for each row execute function enqueue_completed_field_service_order(); create trigger verify_review before insert or update on field_service_review_queue for each row execute function validate_field_service_review_org_integrity();")
const call=role=>db.query("select submit_manual_field_completion($1,1,$2,now(),$3,$4,$5)",[ticket,os,JSON.stringify({signerRole:role,signerName:"Cliente",noCustomerReason:"Ausente",signatureDataUrl:"data:image/png;base64,iVBORw0KGgoAAA==",customerConfirmation:"Cliente",reason:"Atendimento manual",execution:"Instalacao de cabo",result:"Resolvido",returnRequired:"no",finalStatus:"TECHNICALLY_COMPLETED"}),JSON.stringify([{id:material,quantity:"2.5",unit:"metro"}]),JSON.stringify([{storagePath:'manual/'+actor+'/'+os+'/photo',mimeType:'image/png',name:'foto.png'}])])
await assert.rejects(call('CUSTOMER'),/PARTNER_SUBMISSION_ORGANIZATION_MISMATCH/)
console.log("Reproduced PARTNER_SUBMISSION_ORGANIZATION_MISMATCH")
await db.exec(sql('20261218140000_manual_completion_signatures'))
await assert.rejects(db.exec("insert into service_order_partner_submissions(organization_id,manual_order_id) values('"+other+"','"+os+"')"),/ORGANIZATION_MISMATCH/)
for(const role of ['CUSTOMER','TECHNICIAN']){
await db.exec('begin')
await call(role)
const {rows:[row]}=await db.query('select customer_signature_name,customer_signature_data_url,quantity,evidence,administrative_status,status from service_order_partner_submissions,service_order_material_usages,tickets,service_orders')
assert.equal(row.status,'COMPLETED');assert.equal(row.administrative_status,'AWAITING_REVIEW');assert.equal(Number(row.quantity),2.5);assert.equal(row.evidence.length,1);assert.ok(row.customer_signature_data_url);assert.ok(row.customer_signature_name.includes(role==='CUSTOMER'?'Cliente':'Tecnico'))
assert.equal((await db.query("select count(*)::int n from field_service_review_queue q join service_order_partner_submissions s on q.submission_id=s.id and q.service_order_id=s.manual_order_id")).rows[0].n,1)
await db.exec(role==='CUSTOMER'?'rollback':'commit')
console.log(role,'OK')}
await assert.rejects(call('TECHNICIAN'),/MANUAL_INVALID_STATE/)
assert.equal((await db.query("select count(*)::int n from audit_logs where action='MANUAL_FIELD_COMPLETION'")).rows[0].n,1)
assert.equal((await db.query('select count(*)::int n from service_order_material_usages')).rows[0].n,1)
console.log("Persistence, validation queue, audit, isolation, duplicate prevention OK")
await db.close()})().catch(e=>{console.log(e.message,e.where,e.cause?.message);process.exitCode=1})
