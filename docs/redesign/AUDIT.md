# Auditoria profunda UI/UX — OneIT / Unslop

**Data:** 04/12/2026  
**Escopo:** auditoria, sem redesign nesta missão

## Direção

- **Produto:** coordena chamados, OS, visitas técnicas e fechamento financeiro em campo.
- **Caráter:** preciso, calmo e operacional.
- **Mundo:** central de operações conectada ao território e ao trabalho de campo.
- **Momentos:** estados da OS, percurso de atendimento e indicadores confiáveis.
- **Assinatura:** uma linha de percurso entre despacho, agenda, deslocamento, atendimento e validação.

## Método

Foram lidos `SKILL.md`, `signs.md`, `tokens.md`, `visuals.md` e `refs.md` da skill Unslop. Foram inventariados App Router, componentes, tokens CSS, dependências, layouts, estados e testes. A inspeção renderizada local foi tentada com Next isolado em `127.0.0.1:3017`; o navegador integrado não conseguiu alcançar o loopback (`ERR_CONNECTION_REFUSED`).

## Fatos

- 159 páginas `page.tsx`.
- 42 arquivos de componentes.
- 72 rotas de API.
- Shells principais: `src/app/layout.tsx`, `src/app/(portal)/layout.tsx`, `src/app/demo/layout.tsx`.
- Fonte compartilhada: `src/components/oneit/index.ts` e `src/app/globals.css`.
- Existem três sidebars portal e uma sidebar de demonstração.
- Não foram encontrados emojis decorativos nos fontes pesquisados.

## Problemas por criticidade

### P0 — homologação

- Não há evidência renderizada autenticada rota a rota; não é permitido declarar qualidade global ou publicar.
- Build local continua sujeito a `EPERM` em `.next`; precisa de pipeline de homologação ou correção do ambiente.

### P1 — consistência operacional

- `PortalSidebar`, `PortalSidebarV2` e `PortalSidebarLight` coexistem.
- Páginas administrativas e demo usam classes Tailwind locais em vez dos componentes OneIT.
- Tabelas, filtros e formulários apresentam densidades e hierarquias diferentes.
- Field Service, validação, agenda e financeiro exigem validação em viewport touch.

### P2 — acabamento

- Ainda há `uppercase`/tracking em telas legadas.
- Um `hover:scale` permanece em galeria de evidências.
- Status e mensagens de vazio podem ser normalizados por perfil.

## Funcionalidades protegidas

Autenticação, autorização, RLS, tenant, chamados, OS, despacho, agenda, geolocalização, evidências, assinatura, RTO, precificação, BM, PDFs, histórico, links de técnico e fluxos WhatsApp.

## Conclusão

O núcleo compartilhado está em direção consistente, mas a transformação global ainda está **implementada parcialmente e não homologada**. Nenhuma publicação deve ocorrer antes dos screenshots autenticados, regressão funcional e validação de build.

## Gates executados nesta missão

- `npm run typecheck`: concluído sem erro.
- `npm run lint:core-ui`: bloqueado por 1 erro preexistente em `partner-execution-flow.tsx:143` e 1 aviso de variável não utilizada em `ticket-create-flow.tsx:106`.
- Build: não repetido nesta missão; o último resultado conhecido permanece bloqueado por `EPERM` em `.next`.
