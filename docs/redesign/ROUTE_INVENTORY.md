# Inventário de rotas

**Data:** 04/12/2026

| Grupo | Quantidade / observação |
|---|---|
| Páginas App Router | 159 `page.tsx` |
| Rotas de API | 72 `route.ts` |
| Componentes | 42 arquivos em `src/components` |
| Shells | aplicação, portal e demo |

| Grupo | Rotas representativas | Natureza |
|---|---|---|
| Autenticação | `/login`, `/forgot-password`, `/reset-password` | formulário curto |
| Operação | `/portal/tickets`, `/portal/service-orders`, `/portal/scheduling`, `/portal/dashboard` | alta densidade |
| Técnico | `/portal/field`, `/field-service/partner`, `/field-service/partner/access` | touch-first |
| Validação e RTO | `/portal/review`, `/portal/field-service-reports`, `/portal/reports` | evidência e decisão |
| Financeiro | `/portal/field-service/finance`, `/demo/field-service/measurement` | precisão monetária |
| Configuração | `/portal/settings`, `/portal/organizations`, `/portal/technicians` | cadastros mestres |
| SGSTI | `/portal/sgsti/*`, `/demo/sgsti/*` | documental |

## Rotas prioritárias

1. `/login`
2. `/portal/dashboard`
3. `/portal/tickets`
4. `/portal/scheduling`
5. `/portal/service-orders`
6. `/portal/field-service`
7. `/portal/review`
8. `/portal/field`
9. `/portal/field-service/finance`
10. `/field-service/partner/access`

Validar em 1440×1100, 1024×768 e 390×844, nos estados carregando, vazio, erro, sucesso e foco de teclado.
