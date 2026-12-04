# Missão 03 — baseline e rollback

## Branch

- Branch de redesign: `redesign/unslop-system`
- Commit de referência: `3b0a934` (`fix(auth): align login fields`)
- Branch de origem: `fix/dispatch-runtime-diagnostics`
- Estado inicial: worktree já possuía alterações visuais e documentação das missões anteriores; nenhuma foi descartada.

## Proteções

- Nenhuma migration, API, RPC, tabela, policy, endpoint, autenticação ou regra operacional será alterada por esta missão.
- A branch de origem permanece disponível para rollback.
- Rollback: trocar para a branch de origem ou para o commit de referência usando Git, sem `reset --hard`, sem apagar migrations e sem reverter banco.

## Escopo implementado

- Consolidar tokens semânticos e componentes OneIT compartilhados.
- Melhorar shell, controles, tabelas, estados e acessibilidade.
- Não aplicar redesign em produção nesta etapa.

## Dependências e gates

- Next.js 16.4.6, React 19.2.8, Tailwind 4, ESLint 9, Vitest 4.1.
- Typecheck existente deve permanecer verde.
- Lint global possui falha preexistente em `partner-execution-flow.tsx`.
- Build local possui bloqueio EPERM em `.next`; validação por pipeline será necessária antes de qualquer publicação.
