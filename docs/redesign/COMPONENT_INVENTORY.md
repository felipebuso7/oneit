# Inventário de componentes

## Fonte compartilhada OneIT

`OneitButton`, `OneitConfirmation`, `OneitDataTable`, `OneitEmptyState`, `OneitErrorState`, `OneitLoadingState`, `OneitFilterBar`, `OneitKpiGrid`, `OneitMetricCard`, `OneitPageHeader`, `OneitSection`, `OneitStatusBadge`, `OneitNavIcon`, `OneitMaskedInput`, `OneitField`, `OneitInput`, `OneitSelect` e `OneitTextarea`.

## Shell

- `PortalSidebar`
- `PortalSidebarV2`
- `PortalSidebarLight`
- `DemoSidebar`
- `RequesterPortalSidebar`

## Field Service

`PartnerCodeGate`, `SecurePartnerPage`, `PartnerExecution`, `PartnerExecutionFlow`, `ScheduledOrderManagement` e componentes de check-in, execução, conclusão, anexos, assinatura, fila e offline.

## Achados

- Três sidebars representam o mesmo conceito e exigem convergência gradual.
- Tabelas e filtros operacionais ainda são reimplementados localmente.
- Componentes de demo não devem contaminar o shell de produção.
- A fonte de verdade deve ser `src/components/oneit/index.ts` + tokens semânticos em `globals.css`.

Migrar somente após snapshot funcional, preservando props, callbacks, permissões e contratos de dados.
