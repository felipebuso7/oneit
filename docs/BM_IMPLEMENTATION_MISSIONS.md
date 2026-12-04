# ONEIT — Missões de implementação do Boletim de Medição

Especificação principal: missão anexada pelo responsável em 04/12/2026. Este arquivo organiza a execução progressiva sem substituir os requisitos originais.

Ponto de restauração preservado: `stable-2026-12-04` (`86f6891`).

## Status e checkpoints

| Missão | Escopo | Status | Checkpoint | Evidência / bloqueio |
|---|---|---|---|---|
| 1 | Banco, relacionamentos, elegibilidade e prevenção de cobrança duplicada | IMPLEMENTADO LOCAL / MIGRATION PENDENTE | `502fb4a` | Guarda aditiva criada e testada por contrato; aplicação no Supabase e teste transacional real ainda pendentes |
| 2 | Motor centralizado de cálculo e composição financeira | IMPLEMENTADO LOCAL / INTEGRAÇÃO PENDENTE | `502fb4a` (em atualização) | Motor cobre serviço, materiais, deslocamento excedente, hora extra e outros itens; endpoint produtivo ainda usa a função SQL existente |
| 3 | Interface BM, competência e prévia | IMPLEMENTADO LOCAL / HOMOLOGAÇÃO PENDENTE | `502fb4a` | Seleção de organização/competência, geração, workflow e prévia PDF existentes; competência corrigida para exibição pt-BR |
| 4 | Google Sheets efetivo | PENDENTE | — | Requer credencial Google/Drive configurada no backend |
| 5 | PDF executivo e indicadores | PENDENTE | — | Requer contrato final do motor e validação visual |
| 6 | Envio de documentos por e-mail | PENDENTE | — | Requer provedor transacional configurado |
| 7 | Encerramento definitivo, bloqueio e histórico | PENDENTE | — | Depende das missões 1–6 |
| 8 | Testes integrados, regressão, homologação e produção | PENDENTE | — | Só após todas as missões anteriores |

## Regras de avanço

- Cada missão precisa de implementação, testes pertinentes, correções, checkpoint Git e evidência verificável.
- Nenhuma missão incompleta será promovida a produção.
- Migrations são aditivas, não destrutivas e preservam RLS, tenant, histórico e dados financeiros.
- Bloqueios de credenciais externas (Google Sheets/e-mail) devem ser registrados sem simular integração.
