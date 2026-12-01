# Integridade de distância rodoviária

## Implementação confirmada

- Motor: OSRM server-side via `OSRM_BASE_URL`.
- Entrada: eventos persistidos `TRAVEL_STARTED` e `CHECK_IN` recuperados por RPC protegido.
- Coordenadas: URL OSRM usa longitude,latitude na ordem exigida pelo provedor.
- Unidade canônica: metros; conversão para km ocorre somente na apresentação/snapshot.
- Regra: retorno estimado = ida; total estimado = ida × 2.
- Fallback geodésico: não utilizado para cobrança; Haversine permanece diagnóstico.

## Correção aplicada

O RPC `record_partner_road_distance` aceitava `anon`, permitindo que um cliente com token tentasse
submeter uma distância arbitrária. A migration `20261201123000_restrict_road_distance_rpc.sql` revoga
o acesso público e concede execução somente a `service_role`. A rota chama o RPC através de cliente
administrativo server-side, sem expor a chave ao frontend.

Se o provedor ou a variável de serviço estiver indisponível, os eventos permanecem persistidos e a métrica
fica pendente; nenhuma quilometragem zero ou fictícia é criada.

## Limitações não confirmadas

Não foi possível validar quota, disponibilidade ou distância real do OSRM em produção nesta execução.
Também não foi aplicado o migration em Supabase produtivo nem executado o fluxo E2E com dados reais.
