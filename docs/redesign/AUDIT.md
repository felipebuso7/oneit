# Auditoria UI/UX Unslop — OneIT

## Método

Skill Unslop e referências foram lidas. A auditoria combinou inventário do App Router, componentes, tokens CSS,
contrato do Design System e evidências renderizadas existentes.

## Direção

- Produto: coordenação de chamados, equipes, visitas e fechamento financeiro em campo.
- Caráter: preciso, operacional e sóbrio.
- Mundo: central de operações conectada ao território.
- Momentos: estados da OS e percurso de atendimento.
- Assinatura: linha de percurso entre despacho, agenda, deslocamento, atendimento e validação.

## Constatações

1. A base visual já possui azul-petróleo, superfícies claras e estados semânticos.
2. Componentes OneIT e tokens globais são a fonte mais consistente, mas ainda coexistem com classes Tailwind locais.
3. Há risco de densidade irregular entre módulos administrativos, demo e Field Service.
4. Existem três variantes de sidebar (`portal-sidebar`, `portal-sidebar-v2` e `portal-sidebar-light`).
5. `animate-pulse` aparece em loading de anexos e deve permanecer restrito a estados transitórios.
6. A inspeção do domínio oficial foi bloqueada por política de origem do navegador.

## Criticidade

- P0: nenhum bloqueador visual pode ser declarado resolvido sem navegador real.
- P1: consolidar sidebars, tabelas e formulários operacionais.
- P2: uniformizar copy, ícones e estados vazios administrativos.

## Funcionalidades a preservar

Autenticação, autorização, RLS, segregação multiempresa, chamados, OS, despacho, agenda, portal técnico,
geolocalização, evidências, assinatura, RTO, precificação, medições, BM, PDFs e histórico.
