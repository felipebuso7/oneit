# Backlog de transformação

## P0 — antes de homologar

1. Capturar screenshots autenticados antes/depois das dez rotas prioritárias.
2. Validar desktop, tablet e mobile nos estados carregando, vazio, erro e sucesso.
3. Resolver o bloqueio `EPERM` do build local ou executar build no pipeline de homologação.
4. Registrar regressão funcional de despacho, validação, RTO, BM e portal técnico.

## P1 — núcleo operacional

5. Consolidar sidebars sem alterar permissões ou URLs.
6. Migrar tabelas e filtros para `OneitDataTable`/`OneitFilterBar`.
7. Padronizar formulários, mensagens e estados por perfil.
8. Homologar jornada Field Service em toque e conexão instável.

## P2 — acabamento

9. Remover `hover:scale` da galeria legada.
10. Normalizar uppercase/tracking e raios onde não forem semânticos.
11. Adicionar regressão visual automatizada para rotas representativas.

## Critérios de aceite

- Tokens sem valores arbitrários novos.
- Contraste WCAG 2.2 AA aplicável e foco visível.
- Alvos touch de pelo menos 44px.
- Uma ação primária por contexto.
- Sem gradientes cromáticos, glows, blobs, emojis ou animação contínua sem propósito.
- Persistência, RLS, tenant, regras financeiras, PDFs e URLs preservados.
- Screenshots antes/depois e testes registrados.

## Publicação e rollback

Só promover após aprovação humana da versão candidata, build verde, regressão funcional e screenshots autenticados. Rollback deve apontar para referência Git estável anterior, sem reset destrutivo, sem migration reversa automática e sem apagar dados.

## Bloqueios reais

- Navegador integrado não alcançou `127.0.0.1:3017` (`ERR_CONNECTION_REFUSED`).
- Não há sessão autenticada portal disponível para captura completa.
- Build local tem falha EPERM no artefato `.next`.
- Três testes de contrato despacho/RTO já falham fora do escopo visual.
