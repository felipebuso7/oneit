# Inventário de componentes

## Compartilhados

`OneitButton`, `OneitConfirmation`, `OneitDataTable`, `OneitEmptyState`, `OneitErrorState`,
`OneitLoadingState`, `OneitFilterBar`, `OneitKpiGrid`, `OneitPageHeader`, `OneitSection`,
`OneitStatusBadge`, `OneitNavIcon` e `OneitMaskedInput`.

## Shell e Field Service

Sidebars: `PortalSidebar`, `PortalSidebarV2`, `PortalSidebarLight`, `DemoSidebar`, `RequesterPortalSidebar`.
Field Service: `PartnerCodeGate`, `SecurePartnerPage`, `PartnerExecution`, `PartnerExecutionFlow`,
`ScheduledOrderManagement`, formulários de check-in, execução, conclusão, anexos e fila offline.

## Riscos

- Três implementações de sidebar exigem convergência.
- Classes locais Tailwind ainda aparecem em formulários e páginas demo.
- A fonte de verdade recomendada é `src/components/oneit/index.ts` + `src/app/globals.css`.
