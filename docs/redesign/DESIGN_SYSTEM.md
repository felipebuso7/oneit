# Design System proprietário OneIT — proposta v2

## Princípios

1. O estado operacional tem prioridade sobre decoração.
2. Cada tela possui um ponto de atenção principal.
3. Densidade acompanha a tarefa: filas densas, dashboards interpretáveis, formulários claros e mobile sequencial.
4. Cor comunica estado ou ação; não preenche espaço.
5. Componentes compartilhados são a única fonte de chrome, foco, erro e loading.

## Arquitetura

- **Primitivos:** tokens de cor, espaço, tipo, raio, elevação, foco e movimento.
- **Semânticos:** canvas, surface, content, border, action e state.
- **Componentes:** shell, navegação, controls, data display, overlays, feedback e field service.
- **Composições:** dashboard, fila, detalhe de OS, agenda, formulário e jornada móvel.

## Layout

Sidebar 248px desktop; header 60px; conteúdo com padding 24–32px; largura máxima 1440px.
Breakpoints: 640, 768, 1024 e 1280px. Controles desktop 40px; alvos touch 44–48px.

## Estados obrigatórios

Todo componente interativo deve definir default, hover, focus-visible, active, disabled, loading, erro e sucesso quando aplicável. Estado nunca depende apenas de cor.

## Proposta de adoção

O sistema será aplicado somente após aprovação de uma direção visual. A migração começa pelo shell e componentes compartilhados, depois segue por operação, Field Service, validação/RTO e financeiro.
