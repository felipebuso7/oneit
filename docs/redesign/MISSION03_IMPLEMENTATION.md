# Missão 03 — Implementação da arquitetura visual

## Escopo executado

Esta etapa inicia a implementação do Design System aprovado sem alterar contratos de API, banco de dados, autenticação, autorização, RLS, integrações ou regras operacionais.

- Branch de trabalho: `redesign/unslop-system`.
- Referência: `3b0a934` (`fix(auth): align login fields`).
- Tokens semânticos canônicos adicionados em `src/app/globals.css` (`--ds-*`), mantendo aliases legados para migração incremental.
- Shell autenticado do portal passou a consumir o canvas e conteúdo semântico do Design System.
- Sidebar recebeu um contrato semântico (`data-oneit-sidebar`) para a evolução visual sem acoplamento a cores locais.
- Primitivas compartilhadas de controles, botões, painéis, campos e tabelas permanecem concentradas nos componentes existentes.

## Proteções

Nenhuma migration, endpoint, server action, RPC, consulta, estado operacional ou regra de negócio foi alterada nesta missão. O rollback visual consiste em remover os aliases/c classes desta etapa ou voltar a branch de referência; não requer reset de banco.

## Validação desta etapa

- `npm run typecheck`: aprovado.
- `npm run lint:core-ui`: bloqueado por erro preexistente em `src/components/field-service/partner-execution-flow.tsx:143` (`react-hooks/set-state-in-effect`); há também um warning preexistente em `ticket-create-flow.tsx`.
- Build e validação visual autenticada ainda dependem da resolução do bloqueio EPERM em `.next` e de um servidor local acessível ao navegador.

## Próximo gate

Antes de qualquer publicação, executar homologação visual em navegador real (desktop/mobile), comparar screenshots antes/depois e corrigir os gates de lint/build sem tocar no escopo funcional.
