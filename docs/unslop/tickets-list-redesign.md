# Lista de chamados — revisão visual

## Direção

Lista operacional compacta e responsiva: situação e referência ServiceNow primeiro, FSM como identificador secundário, dados agrupados por finalidade e uma ação por chamado conforme o estado persistido. A composição usa superfícies neutras, divisores discretos e destaque azul apenas para seleção/foco e ações operacionais.

## Alterações

- Troca da tabela comprimida por registros em blocos responsivos, com situação, ServiceNow e ação na faixa principal.
- Solicitante, empresa, polo/região, serviço, técnico e visita separados em grupos rotulados.
- Descrição do serviço limitada a duas linhas; o link abre o detalhe completo.
- Identificador ServiceNow ausente permanece explicitamente como não informado; nenhum número é inventado.
- A barra de seleção continua sendo o único lugar para edição/cancelamento contextual. O texto da ação foi ajustado para “Cancelar chamado”, que corresponde à operação existente; a confirmação, a autorização no servidor, o histórico e o tratamento das OS vinculadas foram preservados.
- `TicketActions` continua consumindo `action_state` calculado no servidor. RTO, validação de OS, agendamento, acompanhamento e inconsistências não ganharam regras de apresentação baseadas em inferências locais.

## Verificações

- ESLint nos arquivos alterados: aprovado.
- Testes direcionados da fila e do estado de ação: 25 testes aprovados.
- Typecheck: aprovado.
- `git diff --check`: aprovado.
- `npm run lint:visual`: executado; reportou dois achados preexistentes fora desta tela: `hover:scale` em `src/app/demo/field-service/evidence/page.tsx` e `animate-pulse` em `src/app/globals.css`.
- Build de produção: bloqueado por `EPERM` ao criar diretórios distintos dentro de `.next`, mesmo após remover somente o `.next` deste worktree e tentar novamente. Não foi possível confirmar renderização final em navegador local.
- Nenhum teste autenticado de mutação/cancelamento foi executado; não houve gravação em banco.

## Estado

Implementação local com testes direcionados aprovados; validação visual final e build permanecem pendentes por bloqueio do ambiente Windows. Não homologado nem publicado.
