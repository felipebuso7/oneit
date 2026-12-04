# ONEIT — Missões de implementação do Boletim de Medição

Especificação principal: missão anexada pelo responsável em 04/12/2026. Este arquivo organiza a execução progressiva sem substituir os requisitos originais.

Ponto de restauração preservado: `stable-2026-12-04` (`86f6891`).

## Status e checkpoints

| Missão | Escopo | Status | Checkpoint | Evidência / bloqueio |
|---|---|---|---|---|
| 1 | Banco, relacionamentos, elegibilidade e prevenção de cobrança duplicada | IMPLEMENTADO LOCAL / MIGRATION PENDENTE | `502fb4a` | Guarda aditiva criada e testada por contrato; aplicação no Supabase e teste transacional real ainda pendentes |
| 2 | Motor centralizado de cálculo e composição financeira | IMPLEMENTADO LOCAL / INTEGRAÇÃO PENDENTE | `c4abe6c` | Motor cobre serviço, materiais, deslocamento excedente, hora extra e outros itens; endpoint produtivo ainda usa a função SQL existente |
| 3 | Interface BM, competência e prévia | IMPLEMENTADO LOCAL / HOMOLOGAÇÃO PENDENTE | `502fb4a` | Seleção de organização/competência, geração, workflow e prévia PDF existentes; competência corrigida para exibição pt-BR |
| 4 | Google Sheets efetivo | BLOQUEADO POR CREDENCIAL | — | Não há adaptador Google Sheets nem credencial OAuth/Service Account configurada; não simular publicação |
| 5 | PDF executivo e indicadores | IMPLEMENTAÇÃO PARCIAL / HOMOLOGAÇÃO PENDENTE | — | Prévia PDF existente e rota versionada; indicadores executivos completos ainda não validados |
| 6 | Envio de documentos por e-mail | BLOQUEADO POR CREDENCIAL | — | Adaptador Resend existe em modo DRY_RUN; produção exige `ONEIT_BILLING_EMAIL_MODE=RESEND`, chave e remetente válidos |
| 7 | Encerramento definitivo, bloqueio e histórico | IMPLEMENTAÇÃO EXISTENTE / REVISÃO PENDENTE | — | Máquina de estados, eventos e lock financeiro já existem; falta validar ponta a ponta com o motor ampliado |
| 8 | Testes integrados, regressão, homologação e produção | BLOQUEADO | — | Não pode avançar enquanto a migration não for aplicada/testada no Supabase, Google Sheets/e-mail não tiverem credenciais e o build local/preview não for homologado |

## Regras de avanço

- Cada missão precisa de implementação, testes pertinentes, correções, checkpoint Git e evidência verificável.
- Nenhuma missão incompleta será promovida a produção.
- Migrations são aditivas, não destrutivas e preservam RLS, tenant, histórico e dados financeiros.
- Bloqueios de credenciais externas (Google Sheets/e-mail) devem ser registrados sem simular integração.
