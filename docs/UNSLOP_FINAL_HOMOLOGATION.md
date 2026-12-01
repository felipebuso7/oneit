# Homologação visual final — OneIT

Data da execução: 2026-12-01  
Branch: `feat/unslop-design-system`

## Escopo verificado

A transformação foi revisada no shell compartilhado e nos componentes OneIT que alimentam as rotas
de portal e demonstração. A direção aplicada é operacional, sóbria, com neutros frios, azul-petróleo
estrutural, teal funcional e espaçamento em múltiplos de 4 px.

## Evidências técnicas executadas

| Verificação | Resultado |
|---|---|
| Lint de UI (`npm run lint:core-ui`) | Aprovado; 1 warning preexistente em `ticket-create-flow.tsx:106` |
| Typecheck (`npm run typecheck`) | Aprovado |
| Contrato do Design System (`npx vitest run tests/oneit-design-system-contract.test.ts`) | 3/3 aprovados |
| Build de produção (`npm run build`) | Aprovado no commit anterior da mesma branch |
| Inspeção de diff e tokens | Concluída |
| Inspeção renderizada no domínio oficial | Bloqueada pela política de origem do navegador |

## Alterações confirmadas

- Tokens semânticos e primitives compartilhados em `src/app/globals.css`.
- `OneitButton` usando variantes centralizadas, mantendo compatibilidade legada.
- Sidebar, cabeçalho, filtros, cards, estados e tabelas com superfícies e foco consistentes.
- Critérios permanentes de Unslop e aceite visual adicionados ao `AGENTS.md`.

## Screenshots

Screenshots comparativos não foram gerados nesta execução porque a observação do domínio
`https://www.oneit.tec.br` foi recusada pela política de origem salva do navegador. Os arquivos
QA existentes no repositório são referências históricas, não evidência de uma nova homologação.

## Bloqueio real

O navegador informou que a política de origem impede observar `https://www.oneit.tec.br`. Não foi
utilizado workaround, CDP bruto ou outra superfície para contornar a restrição. Portanto, a
homologação visual final, responsividade observada e smoke test autenticado permanecem pendentes.

## Critérios de aceite

Para classificar como homologado: abrir as rotas representativas em navegador real, capturar antes/depois,
validar desktop e mobile, revisar teclado/foco/contraste, executar estados carregando/vazio/erro/sucesso,
confirmar jornadas críticas e registrar a versão publicada. Até isso ocorrer, o estado correto é
**implementado e testado localmente, mas não homologado visualmente em produção**.

## Publicação e rollback

Não houve push ou deployment nesta execução. O commit de referência da transformação é `d0e461a`.
Publicação deve ocorrer somente após a liberação da origem no navegador, novo build, smoke test e aprovação
humana. Rollback: retornar ao commit anterior estável (`f13604f` ou release aprovada equivalente) e confirmar
health check e versão do domínio.
