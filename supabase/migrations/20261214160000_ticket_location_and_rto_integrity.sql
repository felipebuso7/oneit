-- Preserva polos por contexto: o polo do solicitante e a localidade do chamado
-- são referências distintas. Chamados/OSs/RTOs existentes não são reescritos.
-- CANCELLED é o estado oficial de remoção lógica da fila; não há archived_at
-- ou deleted_at no modelo de tickets.

-- Chaves compostas para garantir tenant e vínculos pai-filho em novas gravações.
create unique index if not exists customer_locations_id_org_customer_uq
  on public.customer_locations(id, organization_id, customer_id);
create unique index if not exists customer_locations_id_org_uq
  on public.customer_locations(id, organization_id);
create unique index if not exists collaborators_id_org_customer_uq
  on public.collaborators(id, organization_id, customer_id);
create unique index if not exists tickets_id_org_uq
  on public.tickets(id, organization_id);
create unique index if not exists service_orders_id_ticket_org_uq
  on public.service_orders(id, ticket_id, organization_id);

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='public.tickets'::regclass and conname='tickets_requester_customer_org_fkey') then
    alter table public.tickets add constraint tickets_requester_customer_org_fkey
      foreign key (requester_collaborator_id, organization_id, customer_id)
      references public.collaborators(id, organization_id, customer_id)
      on update restrict on delete set null (requester_collaborator_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.collaborators'::regclass and conname='collaborators_location_org_fkey') then
    alter table public.collaborators add constraint collaborators_location_org_fkey
      foreign key (location_id, organization_id)
      references public.customer_locations(id, organization_id)
      on update restrict on delete set null (location_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.tickets'::regclass and conname='tickets_location_customer_org_fkey') then
    alter table public.tickets add constraint tickets_location_customer_org_fkey
      foreign key (location_id, organization_id, customer_id)
      references public.customer_locations(id, organization_id, customer_id)
      on update restrict on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.service_orders'::regclass and conname='service_orders_location_org_fkey') then
    alter table public.service_orders add constraint service_orders_location_org_fkey
      foreign key (location_id, organization_id)
      references public.customer_locations(id, organization_id)
      on update restrict on delete set null (location_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.field_service_rto_reports'::regclass and conname='field_service_rto_ticket_org_fkey') then
    alter table public.field_service_rto_reports add constraint field_service_rto_ticket_org_fkey
      foreign key (ticket_id, organization_id)
      references public.tickets(id, organization_id)
      on update restrict on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.field_service_rto_reports'::regclass and conname='field_service_rto_order_ticket_org_fkey') then
    alter table public.field_service_rto_reports add constraint field_service_rto_order_ticket_org_fkey
      foreign key (service_order_id, ticket_id, organization_id)
      references public.service_orders(id, ticket_id, organization_id)
      on update restrict on delete restrict not valid;
  end if;
end $$;

-- Não permita exclusão física do chamado. Use cancel_ticket para remoção lógica
-- com status, histórico e auditoria preservados.
create or replace function public.prevent_ticket_physical_delete()
returns trigger language plpgsql set search_path=public as $$
begin
  raise exception using errcode='23514', message='TICKET_PHYSICAL_DELETE_FORBIDDEN';
end;
$$;
revoke all on function public.prevent_ticket_physical_delete() from public;
drop trigger if exists tickets_prevent_physical_delete on public.tickets;
create trigger tickets_prevent_physical_delete
  before delete on public.tickets for each row execute function public.prevent_ticket_physical_delete();

-- Garante que polo de solicitante continue pertencendo ao mesmo tenant/cliente.
create or replace function public.validate_collaborator_location_scope()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    if new.location_id is not null and not exists (
      select 1 from public.customer_locations l
      where l.id=new.location_id and l.organization_id=new.organization_id
        and (new.customer_id is null or l.customer_id=new.customer_id)
        and l.active
    ) then raise exception using errcode='23514', message='COLLABORATOR_INVALID_LOCATION'; end if;
    return new;
  end if;
  if new.organization_id is distinct from old.organization_id
     or new.customer_id is distinct from old.customer_id
     or new.location_id is distinct from old.location_id then
    if new.location_id is not null and not exists (
      select 1 from public.customer_locations l
      where l.id=new.location_id and l.organization_id=new.organization_id
        and (new.customer_id is null or l.customer_id=new.customer_id)
        and (new.location_id is not distinct from old.location_id or l.active)
    ) then raise exception using errcode='23514', message='COLLABORATOR_INVALID_LOCATION'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.validate_collaborator_location_scope() from public;
drop trigger if exists collaborators_validate_location_scope on public.collaborators;
create trigger collaborators_validate_location_scope
  before insert or update of organization_id, customer_id, location_id on public.collaborators
  for each row execute function public.validate_collaborator_location_scope();

-- Auditoria específica com polo anterior/novo, usuário e tenant. O log geral do
-- RPC continua registrando as demais alterações do perfil.
create or replace function public.audit_collaborator_location_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    if new.location_id is not null then
      insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, before_value, after_value, source)
      values(new.organization_id, auth.uid(), 'COLLABORATOR_LOCATION_ASSIGNED', 'collaborator', new.id,
        jsonb_build_object('location_id', null), jsonb_build_object('location_id', new.location_id), 'WEB');
    end if;
    return new;
  end if;
  if new.location_id is distinct from old.location_id then
    insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, before_value, after_value, source)
    values(new.organization_id, auth.uid(), case when old.location_id is null then 'COLLABORATOR_LOCATION_ASSIGNED' else 'COLLABORATOR_LOCATION_CHANGED' end,
      'collaborator', new.id,
      jsonb_build_object('location_id', old.location_id),
      jsonb_build_object('location_id', new.location_id), 'WEB');
  end if;
  return new;
end;
$$;
revoke all on function public.audit_collaborator_location_change() from public;
drop trigger if exists collaborators_audit_location_change on public.collaborators;
create trigger collaborators_audit_location_change
  after insert or update of location_id on public.collaborators
  for each row execute function public.audit_collaborator_location_change();

-- Também audita mudanças explícitas na localidade histórica de um chamado.
create or replace function public.audit_ticket_location_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.location_id is distinct from new.location_id then
    insert into public.audit_logs(organization_id, actor_id, action, entity_type, entity_id, before_value, after_value, source)
    values(new.organization_id, auth.uid(), 'TICKET_LOCATION_CHANGED', 'ticket', new.id,
      jsonb_build_object('location_id', old.location_id), jsonb_build_object('location_id', new.location_id), 'WEB');
  end if;
  return new;
end;
$$;
revoke all on function public.audit_ticket_location_change() from public;
drop trigger if exists tickets_audit_location_change on public.tickets;
create trigger tickets_audit_location_change
  after update of location_id on public.tickets
  for each row execute function public.audit_ticket_location_change();

-- Trava criação/regeneração de RTO se OS, chamado ou tenant não coincidirem.
-- Cancelamento é soft delete: a RTO continua preservada, mas deixa de ser lida.
create or replace function public.validate_field_service_rto_parent()
returns trigger language plpgsql security definer set search_path=public as $$
declare ticket_row public.tickets%rowtype; order_row public.service_orders%rowtype;
begin
  select * into ticket_row from public.tickets where id=new.ticket_id for update;
  if not found then raise exception using errcode='23503', message='RTO_PARENT_TICKET_NOT_FOUND'; end if;
  -- A FK composta valida o vínculo. Evite bloquear a OS aqui: fluxos de despacho
  -- e reabertura usam ordens distintas para adquirir locks e poderiam criar deadlock.
  select * into order_row from public.service_orders where id=new.service_order_id;
  if not found then raise exception using errcode='23503', message='RTO_PARENT_ORDER_NOT_FOUND'; end if;
  if ticket_row.id is distinct from order_row.ticket_id
     or ticket_row.id is distinct from new.ticket_id
     or ticket_row.organization_id is distinct from new.organization_id
     or order_row.organization_id is distinct from new.organization_id then
    raise exception using errcode='23514', message='RTO_PARENT_INTEGRITY';
  end if;
  if ticket_row.operational_status='CANCELLED' then
    raise exception using errcode='23514', message='RTO_PARENT_TICKET_CANCELLED';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_field_service_rto_parent() from public;
drop trigger if exists field_service_rto_validate_parent on public.field_service_rto_reports;
create trigger field_service_rto_validate_parent
  before insert or update on public.field_service_rto_reports
  for each row execute function public.validate_field_service_rto_parent();

-- A própria política do banco oculta RTOs de tickets cancelados, sem vínculo
-- pai/OS ou em outra organização, inclusive em SELECT direto por ID.
-- A função SECURITY DEFINER devolve somente um booleano. Isso evita depender
-- da política de leitura de tickets (ex.: FINANCE pode ler RTO sem ler tickets).
create or replace function public.is_visible_field_service_rto(p_report_id uuid, p_organization_id uuid)
returns boolean language sql stable security definer
set search_path=public,pg_temp set row_security=off as $$
  select exists (
    select 1
    from public.field_service_rto_reports r
    join public.tickets t on t.id=r.ticket_id and t.organization_id=r.organization_id
    join public.service_orders so on so.id=r.service_order_id and so.ticket_id=t.id and so.organization_id=r.organization_id
    where r.id=p_report_id and r.organization_id=p_organization_id
      and t.operational_status <> 'CANCELLED'
  );
$$;
revoke all on function public.is_visible_field_service_rto(uuid, uuid) from public;
grant execute on function public.is_visible_field_service_rto(uuid, uuid) to authenticated;

drop policy if exists "members read field service rto" on public.field_service_rto_reports;
create policy "members read valid field service rto" on public.field_service_rto_reports
  for select to authenticated using (
    public.is_organization_member(organization_id)
    and public.is_visible_field_service_rto(id, organization_id)
  );
drop policy if exists "managers create field service rto" on public.field_service_rto_reports;
create policy "managers create field service rto" on public.field_service_rto_reports
  for insert to authenticated with check (
    public.has_organization_role(organization_id, array['SUPER_ADMIN','ORG_ADMIN','MANAGER']::public.platform_role[])
    and exists (
      select 1 from public.tickets t
      join public.service_orders so on so.id=field_service_rto_reports.service_order_id
      where t.id=field_service_rto_reports.ticket_id
        and so.ticket_id=t.id
        and t.organization_id=field_service_rto_reports.organization_id
        and so.organization_id=field_service_rto_reports.organization_id
        and t.operational_status <> 'CANCELLED'
    )
  );

-- Constraints NOT VALID preservam os dados antigos sem limpeza automática,
-- mas aplicam-se imediatamente a novas gravações. Validar após relatório das
-- eventuais linhas antigas inconsistentes, sem executar correção em massa.
