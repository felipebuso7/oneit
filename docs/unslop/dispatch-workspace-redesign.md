# Remodelagem do Agendamento de OS

## Objetivo operacional

Guiar o gestor em uma sequência curta: selecionar chamado, conferir os dados, definir técnico, data e horário, confirmar a persistência e só então comunicar o técnico.

## Alterações

- A fila apresenta ServiceNow como identificador principal e FSM como referência interna, com solicitante, empresa, serviço e polo/local.
- Em viewport móvel, a fila recolhe após selecionar um chamado; “Trocar chamado” retorna à seleção sem perder a clareza do fluxo.
- A busca inclui os identificadores, solicitante, empresa, serviço, polo e cidade.
- O painel mostra a etapa atual e a próxima ação.
- A API existente continua sendo `POST /api/field-service/dispatch`, com o payload e as regras de autorização atuais.
- A tela só confirma a visita após `success`, `persisted`, `dispatchId` e `scheduleId` na resposta.
- A abertura do WhatsApp foi separada da persistência. Após confirmação do servidor, a pessoa escolhe abrir o link ou copiar a mensagem.
- Falhas ao preparar acesso/comunicação informam que a visita já foi salva e mantêm disponíveis os IDs persistidos.
- Se Clipboard falhar, a mensagem pode ser selecionada e copiada manualmente.
- Reenvio de OS já existente permanece no fluxo operacional existente.

## Validação

- Testes direcionados: aprovados, 5 arquivos e 10 testes; incluem `tests/portal-field-dispatch-contract.test.ts`, `tests/portal-dispatch-contact-persistence.test.ts`, `tests/field-atomic-dispatch.test.ts`, `tests/field-dispatch-whatsapp.test.ts` e `tests/portal-field-dispatch-empty-technicians.test.ts`.
- Typecheck: aprovado (`npm run typecheck`).
- Lint dos arquivos alterados: aprovado após substituir o efeito síncrono por inicialização derivada dos dados do chamado.
- `lint:visual`: executado; apontou dois achados globais preexistentes e fora desta tela (`hover:scale` na evidência demo e `animate-pulse` no CSS global). O verificador não os trata como falha no modo não estrito.
- Build: repetido após confirmar que não havia processo `node.exe` e criar apenas a pasta gerada ausente; continuou bloqueado por `EPERM`, agora ao criar `.next/server/app/api/field-service/fiscal/batch/[id]`.
- Inspeção em navegador autenticado: não executada; não há `.env.local` neste worktree. Assim, a interface permanece implementada, mas não homologada visualmente.
- Screenshots antes/depois: não produzidos; o ambiente local não tem configuração Supabase para uma sessão autenticada real.

## Limites

Implementado e validado por testes locais não equivale a homologação autenticada. Não houve teste com registro real, produção, commit publicado ou deployment nesta etapa.
