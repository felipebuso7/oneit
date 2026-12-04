# Auditoria final Unslop — 2026-12-04

## Escopo

Auditoria estática independente dos componentes compartilhados, shell, dashboard, telas Field Service e padrões globais. Nenhuma regra de negócio, banco, RLS ou integração foi alterada.

## Fatos verificados

- O Design System compartilhado está documentado em `docs/unslop/design-system.md`.
- Tokens institucionais e componentes-base foram aplicados em `globals.css`, botões, tabelas, filtros, estados, sidebar e dashboard.
- Typecheck concluiu sem erros após a transformação.
- Lint direcionado dos arquivos alterados concluiu sem erros.
- Suíte geral: 499 testes aprovados e 3 falhas preexistentes em contratos de despacho/RTO.
- Build local permanece bloqueado por `EPERM` ao criar diretórios em `.next`, mesmo após limpeza segura do artefato temporário.

## Auditoria de sinais residuais

Os seguintes padrões ainda existem em telas legadas e exigem uma frente separada, sem substituição cega:

- As ocorrências de gradiente em estilos globais legados foram neutralizadas nesta etapa.
- O `animate-pulse` do placeholder de anexo externo foi removido.
- 1 `hover:scale` em galeria de evidências.
- Uso amplo de `rounded-full`, `uppercase` e tracking em telas demo/legadas; nem todo caso é decorativo, portanto a remoção precisa ser revisada por módulo.

## Homologação renderizada

Não homologada. O navegador disponível não possuía sessão autenticada do portal para percorrer todas as rotas e estados. Portanto não foram inventados screenshots antes/depois nem validação de fluxo autenticado.

## Critérios de aceite

1. Tokens compartilhados sem valores arbitrários nas novas alterações.
2. Contraste WCAG AA e foco visível.
3. Alvos touch mínimos de 44px em operações móveis.
4. Estados carregando, vazio, erro e sucesso preservados.
5. Sem regressão funcional ou de persistência.
6. Screenshot antes/depois em desktop e mobile.
7. Build e testes sem bloqueios críticos.

## Publicação e rollback

Publicação está bloqueada até concluir a homologação renderizada e corrigir/aceitar os testes preexistentes. O rollback deve usar a referência Git estável anterior, sem reset destrutivo, preservando banco e migrations.

## Pendências reais

- Sessão autenticada do portal para screenshots e smoke tests.
- Resolver ou registrar formalmente as três falhas de contrato já existentes.
- Corrigir os dois padrões residuais não essenciais (`animate-pulse` e `hover:scale`) no próximo módulo sem alterar fluxo funcional.
- Investigar o bloqueio EPERM do build no ambiente local ou validar por pipeline de homologação.
