# ONEIT Design System — Unslop rollout

## Direção

- **Produto:** central corporativa para coordenar chamados, OS, visitas técnicas e evidências operacionais.
- **Caráter:** preciso, calmo e operacional.
- **Mundo:** central de operações conectada ao trabalho de campo.
- **Momentos:** linha do tempo da OS e indicadores reais de execução.
- **Assinatura:** uma linha de status discreta conectando o chamado à próxima ação.

## Princípios

1. O dado operacional carrega a cor; o chrome permanece neutro.
2. Uma ação principal por contexto.
3. Densidade é deliberada: tabelas para operação, composição para interpretação e etapas para execução móvel.
4. Todos os valores de espaçamento seguem a grade de 4px.
5. Estados de carregamento, vazio, erro, sucesso e foco são parte do componente, não decoração.

## Tokens semânticos

| Token | Valor | Uso |
|---|---|---|
| `--oneit-bg` | `#F5F7FA` | fundo do produto |
| `--oneit-surface` | `#FFFFFF` | superfícies |
| `--oneit-brand-950` | `#062C59` | ação primária/títulos |
| `--oneit-brand-700` | `#0B4B78` | links e foco |
| `--oneit-orange` | `#F36C21` | ação operacional de destaque |
| `--oneit-text-primary` | `#10202B` | texto principal |
| `--oneit-text-secondary` | `#4E6472` | texto secundário |
| `--oneit-text-muted` | `#70818C` | metadados |
| `--oneit-line` | `#DCE3E6` | bordas |
| `--oneit-radius-control` | `8px` | controles |
| `--oneit-radius-card` | `12px` | cards |
| `--oneit-shadow-panel` | `0 1px 3px rgb(16 32 43 / 8%)` | elevação mínima |

## Componentes

- `OneitButton`: primário, secundário, ação e destrutivo; loading com saída garantida.
- `OneitPageHeader`: contexto, título, descrição e ações.
- `OneitDataTable`: cabeçalho neutro, hover e foco de linha.
- `OneitFilterBar`: região semântica de pesquisa, com filtros recolhíveis nas telas que exigem densidade.
- `OneitSection`, estados vazio/carregando/erro e badges semânticos.

## Regras de uso

- Uma família tipográfica, pesos 400/500/600.
- Sentence case; sem labels decorativos em caixa alta rastreada.
- Ícones de uma biblioteca, 16–18px, stroke consistente.
- Sem gradientes de matiz, glow, blobs, sombras coloridas ou animações contínuas.
- Tabelas para gestão; dashboards para interpretação; formulários para preenchimento; agenda para tempo; mobile para próxima ação.

## Rollout

1. Tokens e componentes compartilhados (aplicado neste checkpoint).
2. Shell, sidebar, header e navegação.
3. Dashboard e telas operacionais.
4. Validação, RTO e financeiro.
5. Jornada do técnico e estados responsivos.
6. Regressão visual e homologação antes de produção.

Cada módulo deve registrar screenshot original/final, viewport, estados testados e pendências em seu respectivo registro de homologação.
