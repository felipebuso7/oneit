# Autenticação e perfis

## Implementado

- Login administrativo em `/login`.
- Logout, recuperação e redefinição de senha.
- Sessão server-side com Supabase Auth.
- Callback de confirmação de sessão.
- Portal protegido por `requireUser`.
- Suporte preparado para sessão OIDC self-hosted no modo VPS.
- Portal de campo restrito ao papel `TECHNICIAN`.
- Cadastro administrativo de técnicos protegido por organização e papel administrativo.
- Convite seguro de acesso para técnico fixo, vínculo por e-mail confirmado e `user_id`, com papel mínimo `TECHNICIAN` e auditoria transacional.
- Novos técnicos fixos com e-mail recebem convite automaticamente; parceiros permanecem no fluxo externo de OS.
- Convite do Supabase é confirmado no callback e direciona à criação de senha pessoal antes do portal de campo.
- Perfis exclusivamente `TECHNICIAN` são direcionados a `/portal/field`; o shell mostra somente a navegação de campo.
- RLS remove leitura ampla de membro organizacional para papel exclusivamente técnico e concede contexto limitado às OS/chamados atribuídos.

## Matriz de capacidades

| Papel | Administração | Despacho Field | Execução Field | Faturamento | Auditoria |
| --- | --- | --- | --- | --- | --- |
| SUPER_ADMIN | Sim | Sim | Não como técnico | Sim | Sim |
| ORG_ADMIN | Sim | Sim | Não como técnico | Sim | Sim |
| MANAGER | Não global | Sim | Não como técnico | Não | Sim |
| DISPATCHER | Não | Sim | Não como técnico | Não | Não |
| TECHNICIAN | Não | Não | Sim | Não | Não |
| FINANCE | Não | Não | Não | Sim | Não |
| AUDITOR | Não | Não | Não | Não | Sim |

O tipo de técnico `PARTNER` é uma classificação operacional do cadastro, não um papel administrativo. O acesso externo do parceiro deve continuar sendo feito pelo link/código da OS, sem sessão no portal de gestão.

## Homologação obrigatória

Antes da produção, testar com contas reais em ambiente isolado:

1. login, logout, expiração e recuperação de senha;
2. segregação entre organizações;
3. técnico sem acesso a administração, faturamento e precificação;
4. financeiro sem acesso à execução de campo;
5. gestor com despacho e validação, sem administração global;
6. auditor com leitura de trilhas, sem alteração operacional;
7. link externo do técnico sem autenticação administrativa;
8. RLS aplicada no banco e comportamento após revogação de papel.

Os testes locais validam contratos de código, mas não substituem essa homologação no provedor de identidade e no banco reais.

## Provisionamento de técnico fixo

O administrador da organização pode enviar acesso para técnico interno ativo e ainda sem `user_id`. A operação exige `SUPER_ADMIN` ou `ORG_ADMIN` na mesma organização; o servidor localiza ou convida a identidade Auth pelo e-mail e chama `provision_technician_portal_access`, que valida identidade, organização, perfil, conflitos de papel e vínculo único, grava auditoria e retorna o vínculo persistido. Nenhuma senha é definida pelo administrador. Convites expirados podem ser reenviados pelo fluxo administrativo sem criar outra identidade. Técnicos parceiros não recebem acesso ao portal por esse mecanismo.

O portal para técnico puro fica limitado ao `/portal/field` e subrotas; RLS permite os registros operacionais necessários apenas para chamados atribuídos. A migration `20261214190000_technician_portal_auth_scope.sql` precisa ser aplicada antes de publicar o código que depende dela. O E2E com conta de técnico e a confirmação de e-mail devem ser registrados após deployment.
