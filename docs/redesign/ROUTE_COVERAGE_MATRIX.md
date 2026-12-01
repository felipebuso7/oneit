# Matriz de cobertura do redesign integral

Data: 2026-12-01  
Branch: `feat/redesign-visual-architecture`

## Estado de execução

O App Router contém 159 páginas. A matriz abaixo usa os grupos funcionais do inventário para impedir
que uma área seja esquecida. A coluna visual permanece `PENDENTE` quando a página não foi observada
em navegador real; build e leitura de código não substituem screenshot renderizado.

| Grupo | Rotas cobertas | Visual | Funcional | Responsivo | Evidência | Pendência |
|---|---|---|---|---|---|---|
| Autenticação | `/login`, `/forgot-password`, `/reset-password`, `/auth/confirm` | PENDENTE | BUILD | PENDENTE | nenhuma captura nova | origem do navegador |
| Operação | `/portal/tickets*`, `/portal/service-orders`, `/portal/scheduling`, `/portal/field-service*` | PENDENTE | BUILD | PENDENTE | screenshots históricos | origem do navegador |
| Técnico | `/portal/field*`, `/field-service/partner*` | PENDENTE | BUILD | PENDENTE | screenshots históricos | dispositivo/origem |
| Financeiro | `/portal/field-service/finance`, `/demo/field-service/fiscal*`, `/demo/field-service/measurement` | PENDENTE | BUILD | PENDENTE | nenhuma captura nova | origem do navegador |
| Configuração | `/portal/settings*`, `/portal/organizations`, `/portal/locations`, `/portal/technicians` | PENDENTE | BUILD | PENDENTE | nenhuma captura nova | origem do navegador |
| Governança | `/portal/sgsti*`, `/portal/governance-*`, `/portal/audit*`, `/portal/risks*` | PENDENTE | BUILD | PENDENTE | nenhuma captura nova | origem do navegador |
| Demonstração | `/demo/*` | PENDENTE | BUILD | PENDENTE | protótipos isolados | dados e browser |

## Critério de conclusão

Cada uma das 159 páginas deve receber screenshot antes/depois, estado funcional testado, viewport desktop
e mobile verificado e pendência classificada. Nenhuma linha acima está homologada visualmente nesta etapa.
