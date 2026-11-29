# P0 — Falha ao iniciar deslocamento no atendimento de campo

## Status da investigação

Investigação estática concluída no código e nas migrations versionadas. A reprodução autenticada no domínio produtivo, com um atendimento controlado, não foi possível nesta execução: não há sessão/token produtivo disponível e o ambiente não permitiu validação de logs do Supabase/Vercel. Portanto, fatos de código abaixo estão confirmados; ocorrência específica em produção permanece não reproduzida.

## Descrição

O técnico autoriza a geolocalização, visualiza a mensagem de localização registrada e, na mesma interação, recebe `ACCESS_INVALID` ao registrar o evento `TRAVEL_STARTED`.

## Fluxo rastreado

1. `src/components/field-service/partner-execution-flow.tsx` executa `move("TRAVEL_STARTED", ...)`.
2. `captureLocation()` chama `navigator.geolocation.getCurrentPosition` e define `locationStatus = "captured"` antes da persistência remota.
3. `submitEvent()` envia `POST /api/field-service/partner/event` com `{ token, code, event: "TRAVEL_STARTED", location }`.
4. `src/app/api/field-service/partner/event/route.ts` valida o payload e chama `submit_partner_service_order_event`.
5. A RPC chama `assert_partner_access`, valida estado `DISPATCHED`, atualiza a OS para `TRAVELING` e grava `service_order_events`.
6. Trigger/migration `20261126210000_persist_partner_travel_location.sql` registra a localização em `service_order_location_events` e atualiza `service_order_travel_metrics`.

## Evidências confirmadas

- `ACCESS_INVALID` é produzido pela rota HTTP como fallback para **qualquer erro RPC não classificado**. Assim, falhas de autorização, assinatura da função, RLS/configuração, estado, banco indisponível ou migração ausente podem ser apresentados ao cliente como se fossem token inválido.
- A mesma rota só diferencia explicitamente `INVALID_STATE`, dados de execução, expiração e bloqueio. `PARTNER_EVENT_INVALID`, `PARTNER_LOCATION_INVALID`, erro de função inexistente e outros erros são convertidos em HTTP 401 `ACCESS_INVALID`.
- `assert_partner_access` considera inválido token inexistente ou código incorreto; considera expirado acesso revogado/expirado; bloqueia após cinco tentativas inválidas.
- O aceite (`accept_partner_service_order`) não revoga o acesso nem altera o token. Ele apenas exige estado `DISPATCHED` e grava evento `ACCEPTED` vinculado ao `partner_access_id`.
- `redispatch_service_order` revoga acessos anteriores. Um link aberto antes de uma reatribuição, portanto, pode legitimamente deixar de funcionar.
- A interface define a localização como capturada antes de confirmar o `POST`. Se o `POST` falhar, o usuário pode ver a mensagem de GPS e depois `Não foi possível registrar: ACCESS_INVALID`, caracterizando feedback conflitante. Isso explica o sintoma visual, mas não comprova qual condição de banco ocorreu.
- A RPC vigente `submit_partner_service_order_event` exige OS em `DISPATCHED` para deslocamento. Se a OS estiver em `TRAVELING`, `CHECKED_IN`, `COMPLETED` ou outro estado, retorna `PARTNER_EVENT_INVALID_STATE`, que atualmente também é mascarado como `ACCESS_INVALID` pela rota.

## Arquivos, funções e tabelas envolvidos

- `src/components/field-service/partner-execution-flow.tsx`: captura GPS, feedback e payload.
- `src/app/api/field-service/partner/event/route.ts`: validação HTTP, mapeamento de erros e chamada RPC.
- `src/app/api/field-service/partner/context/route.ts`: validação inicial e registro de falhas de acesso.
- `supabase/migrations/20261001348000_partner_access_execution.sql`: `assert_partner_access`, contexto e submissão inicial.
- `supabase/migrations/20261024134000_partner_acceptance_event.sql` e `20261024135000_partner_access_progress.sql`: aceite e progresso.
- `supabase/migrations/20261126210000_persist_partner_travel_location.sql`: evento, localização e métricas.
- Tabelas: `service_order_partner_accesses`, `service_orders`, `service_order_events`, `service_order_partner_submissions`, `service_order_location_events`, `service_order_travel_metrics`, `audit_logs`.

## Causa raiz comprovada / hipóteses

### Comprovado

1. A API mascara erros distintos como `ACCESS_INVALID`, impedindo diagnóstico operacional confiável.
2. A UI confirma a captura local do GPS antes da confirmação de persistência remota, gerando mensagem de sucesso prematura/confusa.
3. A reatribuição revoga tokens antigos; links anteriores ficam inválidos por regra de segurança.

### Ainda não confirmado

- Token/código inválido ou expirado no atendimento específico.
- Link antigo após reatribuição.
- Estado da OS divergente de `DISPATCHED`.
- Migration/RPC ausente ou divergente no Supabase produtivo.
- Falha de permissão, RLS, assinatura ou indisponibilidade do Supabase.
- Particularidade de Safari/iPhone, WhatsApp ou cookies. O fluxo usa `sessionStorage` somente no handoff inicial; isso precisa ser validado em dispositivo real.

## Impacto

- Operacional: técnico pode ficar impedido de iniciar deslocamento e continuar a jornada.
- Rastreabilidade: localização pode existir apenas no dispositivo, sem evento persistido.
- Financeiro: duração/deslocamento/RTO podem ficar incompletos; não há evidência de cobrança automática indevida neste incidente.
- Segurança: revelar se o token existe pode facilitar enumeração; a correção deve preservar respostas externas genéricas, mas registrar causa interna segura.

## Próxima correção prioritária (Missão 02)

1. Alterar o mapeamento de erros da rota para códigos operacionais específicos e seguros (`EVENT_INVALID_STATE`, `LOCATION_INVALID`, `ACCESS_EXPIRED`, `ACCESS_LOCKED`, `ACCESS_INVALID`, `SERVER_CONFIGURATION_ERROR`), mantendo detalhes somente em logs estruturados.
2. Remover o sucesso de GPS como confirmação de evento: exibir “localização capturada, registrando…” e somente confirmar após HTTP 2xx.
3. Instrumentar correlação por `service_order_id`/request id sem registrar token bruto, código ou coordenadas sensíveis desnecessariamente.
4. Criar teste de contrato para cada erro RPC e teste de UI garantindo que falha de persistência não deixe estado visual concluído.
5. Homologar com OS controlada em Safari/iPhone e Android, incluindo link após aceite e após reatribuição.
6. Comparar migrations aplicadas e assinatura RPC do Supabase produtivo antes de qualquer alteração de dados.

## Critérios de aceite

- `TRAVEL_STARTED` só aparece como concluído após confirmação HTTP 2xx e persistência do evento.
- Falha de estado, expiração, bloqueio, payload e configuração são diferenciadas para o operador sem expor segredos.
- Token revogado por reatribuição é rejeitado e novo link funciona.
- Coordenada, precisão, horário e status ficam persistidos em `service_order_location_events`/`service_order_travel_metrics`.
- Repetição segura não cria duplicidade e não permite avanço incompatível.
- Testes automatizados passam e o cenário controlado é validado em navegador móvel real.

## Correção implementada na Missão 02

- Commit `7714e3b`: a rota de eventos passou a diferenciar estado inválido, localização inválida, acesso expirado/bloqueado, erro de dados e indisponibilidade de persistência; somente falhas de credencial continuam como `ACCESS_INVALID`.
- A interface agora distingue localização capturada localmente de localização persistida. A mensagem de sucesso só é exibida após resposta HTTP 2xx.
- O handoff token/código permanece no `sessionStorage` durante a sessão do navegador, permitindo recarga/reabertura da página no mesmo contexto sem perder a jornada. O token continua sujeito à expiração, revogação e validação RPC.
- Foram adicionados 3 testes de regressão, totalizando 10 testes aprovados no conjunto direcionado.

Ainda não homologado em produção: a versão corrigida não foi publicada neste ambiente e não houve teste em Safari iOS/Chrome Android com token real.

## Complemento — Missão 03

- O fluxo agora apresenta o estado `Obtendo localização` antes do callback do navegador.
- Cada evento solicita uma posição atual (`maximumAge: 0`), evitando reutilização automática de coordenadas antigas no check-in.
- O estado de sucesso continua condicionado à resposta HTTP 2xx da transação de evento; falhas retornam ao estado de erro e permitem nova tentativa pelo botão da etapa.
- A persistência transacional existente grava o horário oficial no servidor (`clock_timestamp()`), status e evento de auditoria; a constraint única por OS/acesso/evento evita duplicidade.

## Complemento — Missão 04

- A inspeção do repositório não encontrou provedor de roteamento rodoviário configurado nem chamada de API de mapas para transformar coordenadas em percurso faturável.
- O RTO diferencia `straight_line_distance_m` de `distance_one_way_km` e mantém `travel_calculation_status` pendente quando não há rota confirmada.
- Foi criado `src/lib/field-service/distance-billing.ts`, que impede que distância em linha reta ou cálculo pendente resulte em quilometragem faturável. Ida/retorno só são calculados quando o método é `ROAD_ROUTING`.
- Foram adicionados testes de rota confirmada, linha reta não faturável e provedor indisponível.
- Dependência externa real: para cálculo rodoviário produtivo é necessária configuração de um provedor autorizado (URL, credencial, limites e política de retenção). Nenhuma integração fictícia foi ativada.

## Missão 05 — auditoria de regressão

- Suíte automatizada completa: **188 arquivos e 448 testes aprovados**.
- Auditoria estática de migrations: **231 migrations encontradas, nenhum alerta estático**.
- Lint do Field Service: 0 erros; 1 warning existente em `src/components/field-service/partner-code-gate.tsx` sobre dependência de `useEffect` (`submit`).
- Cobertura existente confirma contratos de aceite, deslocamento, check-in, checkout, RTO, BM, idempotência, RLS e concorrência de revisão.
- Lacunas não simuladas como evidência real: Safari/iPhone físico, Android/Chrome físico, abertura real pelo WhatsApp, fechamento/reabertura de navegador real, rede móvel instável, falha real do Supabase/provedor de rotas e carga concorrente produtiva.
- Não houve mutação em dados produtivos nem homologação no domínio de produção nesta execução.

## Missão 06 — implantação e homologação

- Typecheck: aprovado.
- Lint do Field Service: 0 erros e 1 warning não bloqueante em `partner-code-gate.tsx`.
- Build: bloqueado por `EPERM` do Windows ao remover artefato existente em `.next`.
- Verificação de ambiente produtivo: bloqueada; variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ONEIT_APP_URL` e `ONEIT_DEPLOYMENT_MODE` não estão disponíveis neste ambiente local.
- Push/deployment: não executados; não há credenciais/conectividade funcional com GitHub/Vercel/Supabase.
- Smoke test produtivo e testes em iPhone Safari/Android Chrome: não executados.

**Classificação atual: CORRIGIDO, MAS NÃO IMPLANTADO.**
