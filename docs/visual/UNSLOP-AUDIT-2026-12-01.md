# Auditoria visual independente — ONEIT

Data: 01/12/2026  
Status: diagnóstico; nenhuma alteração funcional ou visual aplicada nesta etapa.

## Limitação

A skill `Unslop` não está instalada/disponível nesta sessão. A revisão abaixo usa os mesmos critérios anti-padrões (vibe coding/IA) como análise manual; não representa uma execução da skill.

## Evidências visuais disponíveis

Screenshots existentes no repositório: `oneit-tickets-qa.png`, `oneit-tickets-detail-qa.png`, `oneit-field-qa.png`, `oneit-field-validation-qa.png`, `oneit-technicians-qa.png`, `oneit-inventory-qa.png`, `oneit-sgsti-qa.png`, `sgsti-dashboard-ui.png`, `sgsti-agenda-action-ui.png` e variações.

## Diagnóstico priorizado

| Área | Criticidade | Sinal observado | Direção de correção |
|---|---:|---|---|
| Portal administrativo | P1 | Repetição de cards brancos, bordas e sombras em muitas telas; reduz hierarquia e densidade operacional. | Consolidar superfícies e reservar cards para agrupamentos reais. |
| Formulários | P1 | Padrões de campos e ações variam entre módulos; muitos placeholders assumem papel de instrução. | Usar componentes compartilhados, labels persistentes e estados consistentes. |
| Tabelas/listagens | P1 | Ações, densidade e estados vazios não têm uma linguagem única em todos os módulos. | Padronizar cabeçalho, linha, ações contextuais, loading e empty state. |
| Field Service mobile | P1 | Estrutura orientada à ação é melhor, mas ainda há excesso de painéis arredondados e mensagens de status empilhadas. | Reduzir chrome visual e destacar apenas a próxima ação. |
| Navegação | P1 | Menus e agrupamentos são extensos; caminhos operacionais podem exigir retorno ao menu. | Melhorar navegação contextual e manter estado de filtros/posição. |
| Tipografia | P2 | Mistura de tamanhos utilitários e tracking em labels; risco de hierarquia artificial. | Definir escala tipográfica e limitar uppercase/tracking a metadados. |
| Iconografia | P2 | Ícones e símbolos textuais aparecem em implementações paralelas. | Adotar uma família única e rótulos acessíveis. |
| Responsividade | P1 | Formulários e tabelas extensas exigem validação em viewport estreita; risco de overflow e ações fora da área útil. | Testar 1366/1440/1920, tablet e mobile; usar overflow localizado. |
| Acessibilidade | P1 | Há bons `aria-label` em partes do portal, mas cobertura uniforme não foi comprovada. | Rodar axe/teclado/foco em todas as rotas críticas antes do redesign. |

## Rotas a homologar

`/portal`, `/portal/tickets`, `/portal/service-orders`, `/portal/field-service`, `/portal/scheduling`, `/portal/routes`, `/portal/review`, `/portal/field-service-reports`, `/portal/reports`, configurações de cadastros e portal técnico externo.

## Critérios para a próxima etapa

1. Nenhuma tela nova sem tokens/componentes compartilhados.
2. Cada alteração visual deve ter screenshot antes/depois.
3. Estados loading, vazio, erro, sucesso, disabled e focus devem ser verificáveis.
4. Ações operacionais primárias devem ser identificáveis sem depender de cor.
5. Não publicar redesign sem regressão funcional e acessibilidade.

## Estado

Diagnóstico entregue para aprovação. Não há backlog de implementação iniciado por este documento.
