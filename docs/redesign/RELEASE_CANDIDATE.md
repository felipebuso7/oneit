# Release candidate e rollback

## Gates locais

- `npm run lint:core-ui`: aprovado com warning preexistente em `ticket-create-flow.tsx:106`.
- `npm run typecheck`: aprovado.
- `npx vitest run tests/oneit-design-system-contract.test.ts`: 3/3 aprovados.
- `npm run build`: aprovado na linha anterior de commits da branch.

## Publicação

Não houve push, deployment ou promoção. A publicação exige aprovação humana após inspeção renderizada,
smoke tests autenticados e confirmação da versão no domínio oficial.

## Rollback

Retornar ao commit aprovado anterior (`2139873` ou release equivalente), executar build/health check e
confirmar o domínio. Não remover dados nem aplicar migrations para rollback visual.
