# Backlog consolidado

| ID | Prioridade | Item / critério de aceite | Dependências | Status | Evidência |
|---|---|---|---|---|---|
| GOV-001 | P1 | Confirmar smoke test e commit efetivo no domínio Vercel | Acesso ao projeto Vercel | BLOCKED_EXTERNAL | Domínio/deployment não verificáveis nesta sessão; requer acesso Vercel |
| QA-001 | P1 | Executar E2E visual e RLS bilateral em ambiente autorizado | Credenciais de teste | BLOCKED_EXTERNAL | Requer dois usuários/tenants autorizados; `docs/QUALITY_STRATEGY.md` |
| OPS-001 | P2 | Medir restauração e RPO/RTO reais | Backup e ambiente isolado | BLOCKED_EXTERNAL | Requer backup e ambiente isolado; `docs/OPERABILITY.md` |
| BI-001 | P2 | Integrar consumo Power BI com credencial segregada | Decisão de integração | BLOCKED_DEPENDENCY | Requer definição do conector e credencial segregada |
| MTX-001 | P1 | Validar portal móvel completo em navegador/dispositivo real, incluindo WhatsApp, GPS, uploads e checkout | Ambiente E2E e dispositivo autorizado | BLOCKED_EXTERNAL | Requer dispositivo/navegador e credenciais; verificação estática da migration unificada passou (assinatura, eventos e `IN_SERVICE`); código nos commits `81751b3`, `4c1754f` |
| CAL-001 | P1 | Aplicar calendários operacionais ao cálculo de SLA/OLA e validar agenda em navegador | Regra de calendário comercial e testes de banco | BLOCKED_DEPENDENCY | `/portal/calendars` ainda informa que a aplicação aos deadlines será ativada em incremento posterior |
| MAIL-001 | P1 | Disponibilizar configuração administrativa do provedor de e-mail de BM, com persistência e reconexão segura | Credenciais OAuth Google ou chave do provedor de envio | BLOCKED_EXTERNAL | Tela e tabela de configuração implementadas; conexão real depende de credenciais/provedor e callback OAuth; nenhum segredo é armazenado |
| FS-DISPATCH-001 | P0 | Reconstruir atribuição de visita com comando transacional único para envio automático e fallback manual, idempotência e diagnóstico | Aplicar migration `20261203100000_create_technician_dispatch_v2.sql`; smoke test autenticado | IMPLEMENTED_NOT_PUBLISHED | Serviço `createTechnicianDispatch`, rota fina, RPC aditiva e 16 contratos direcionados aprovados; publicação e persistência real ainda dependem da migration e smoke test autenticado |
| FS-UI-002 | P1 | Guiar o agendamento por etapas, distinguir persistência da comunicação e manter fallback manual | Revisão autenticada em navegador e regressão visual | IMPLEMENTED_NOT_HOMOLOGATED | Contrato, typecheck e lint direcionado em execução/conclusão local; sem configuração Supabase para inspeção autenticada; ver `docs/unslop/dispatch-workspace-redesign.md` |

Itens novos devem manter ID, prioridade, dependências, critério objetivo, status e evidência.
