# OneIT Design System v2

## Direção

O OneIT é uma central de operações de campo. A interface deve ser precisa, operacional,
sóbria e discretamente humana. A riqueza visual fica nos estados da operação e no percurso
da OS; o chrome permanece neutro e silencioso.

## Fonte única

Os tokens globais vivem em `src/app/globals.css`. Componentes compartilhados são exportados
por `src/components/oneit/index.ts`. Páginas não devem criar variantes locais de botões,
controles, painéis ou estados quando um componente compartilhado atender ao caso.

## Tokens semânticos

- Superfícies: `--oneit-bg`, `--oneit-surface`, `--oneit-surface-raised`.
- Texto: `--oneit-text-primary`, `--oneit-text-secondary`, `--oneit-text-muted`.
- Marca e foco: `--oneit-petrol-*`, `--oneit-accent`, `--oneit-accent-strong`.
- Semântica: `--oneit-success`, `--oneit-warning`, `--oneit-danger`, `--oneit-info`.
- Espaçamento: escala de 4 px (`--oneit-space-*`).
- Raio: controles 8 px, cards 12 px, painéis 16 px.
- Movimento: `--oneit-duration-fast`, `--oneit-duration-standard` e uma curva padrão.

## Componentes

`OneitButton` usa as variantes primária, secundária, ação e perigo com estados de loading,
disabled e foco. Controles compartilhados podem consumir `.oneit-control`; painéis usam
`.oneit-panel`; metadados usam `.oneit-meta`; números usam `.oneit-numeric`.

Cabeçalhos, tabelas, filtros, estados vazios, erros e confirmações permanecem nos componentes
OneIT existentes e devem ser migrados progressivamente, uma tela por vez.

## Acessibilidade

- Foco visível em teclado.
- Contraste AA para texto e controles.
- Alvos touch de 44 px no portal mobile.
- Mensagens de erro associadas aos campos.
- Rolagem de tabelas preservada em telas estreitas.

## Regras de adoção

1. Não alterar APIs, autorização, persistência ou regras de negócio por motivo visual.
2. Não usar gradientes, glows, sombras coloridas ou emojis como iconografia.
3. Manter labels em sentence case e valores numéricos tabulares.
4. Validar cada migração com lint, typecheck, testes relevantes e inspeção renderizada.
5. Registrar exceções visuais no inventário de UI/UX.
