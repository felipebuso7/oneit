# Registro de mudanças

| ID | Data | Mudança | Impacto | Evidência |
|---|---|---|---|---|
| CHG-001 | 2026-11-26 | Implantação da governança PMO documental | Nenhuma alteração funcional | Commit desta atualização |
| CHG-002 | 2026-12-14 | Acesso seguro ao portal para técnicos fixos: convite Supabase, vínculo de identidade auditado, direcionamento de rota e RLS mínimo | Cria e vincula usuários somente após ação autorizada; restringe perfil TECHNICIAN aos atendimentos atribuídos; parceiros permanecem fora do login | `TECH-AUTH-001`; testes `tests/technician-auth-provisioning.test.ts`; migration `20261214190000_technician_portal_auth_scope.sql`; ainda não publicado |
