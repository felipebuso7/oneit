# Design System proprietário OneIT — proposta

## Princípios

1. O estado operacional é mais importante que a decoração.
2. Uma tela tem um ponto de atenção principal.
3. Densidade acompanha a tarefa: filas densas, formulários claros, dashboards interpretáveis e mobile direto.
4. Dados reais e relações oficiais nunca são substituídos por conteúdo ilustrativo.
5. A cor comunica estado; não preenche espaço.

## Tokens semânticos

Base proposta: `surface.canvas`, `surface.panel`, `surface.raised`, `content.primary`, `content.secondary`,
`content.muted`, `border.subtle`, `brand.structure`, `accent.action`, `state.success`, `state.warning`,
`state.danger`, `state.info`, `focus.ring`.

Escala: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Controles 40 px; toque 44 px; linhas de tabela 44–48 px.

## Layout

Sidebar 248 px em desktop, header 60 px, conteúdo com padding 24–32 px e largura fluida até 1440 px.
Breakpoints: 640 (mobile), 768 (tablet), 1024 (desktop compacto), 1280 (desktop amplo).

## Acessibilidade

Contraste AA, foco visível, ordem de leitura semântica, labels persistentes, erro associado ao campo, Escape
em overlays e nenhum estado comunicado somente por cor.
