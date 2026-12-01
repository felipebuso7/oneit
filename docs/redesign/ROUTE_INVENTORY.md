# Inventário de rotas

Inventário obtido do App Router em 2026-12-01:

- 159 páginas (`page.tsx`), incluindo autenticação, portal, demo, Field Service e SGSTI.
- 72 rotas de API (`route.ts`).
- Layouts principais: `src/app/layout.tsx`, `src/app/(portal)/layout.tsx`, `src/app/demo/layout.tsx`.

## Grupos

| Grupo | Rotas representativas | Densidade |
|---|---|---|
| Autenticação | `/login`, `/forgot-password`, `/reset-password` | baixa |
| Operação | `/portal/tickets`, `/portal/service-orders`, `/portal/scheduling`, `/portal/field-service` | alta |
| Técnico | `/portal/field`, `/field-service/partner`, `/field-service/partner/access` | touch-first |
| Financeiro | `/portal/field-service/finance`, `/demo/field-service/fiscal`, `/demo/field-service/measurement` | alta |
| Configuração | `/portal/settings`, `/portal/organizations`, `/portal/locations`, `/portal/technicians` | formulários |
| SGSTI | `/portal/sgsti/*` | documental |

O build confirma a geração das rotas. A validação visual rota a rota requer origem de navegador autorizada.
