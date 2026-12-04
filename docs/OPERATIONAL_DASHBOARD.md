# Dashboard operacional

## Fontes e decisões

- A rota principal `/portal` agora usa o dashboard operacional real; a navegação chama a área de `Dashboard`.
- O tenant é obtido pela sessão e pelos papéis do usuário; nenhuma organização é aceita do cliente.
- Chamados, polos, regiões, empresas, técnicos, histórico administrativo, materiais e revisões de deslocamento são consultados no servidor com RLS.
- Período personalizado prevalece sobre competência. Sem filtro temporal, a tela mostra todo o histórico visível e o backlog representa o estado atual.
- Chamados fechados usam eventos administrativos `CLOSED`, não apenas o usuário que alterou o estado.
- Quilometragem média usa `one_way_km` validado e exclui nulos do denominador.
- Visitas improdutivas ficam como indisponíveis porque o schema atual não possui um status oficial persistido para essa classificação; nenhum zero fictício é exibido.
- “Chamados fechados — volume” foi consolidado no único KPI `Chamados fechados`, evitando duplicidade visual.

## Segurança e escopo

- O usuário e as organizações são derivados exclusivamente da sessão autenticada; filtros de URL não definem tenant ou organização.
- As consultas permanecem sob RLS e incluem apenas organizações obtidas por `user_roles`.
- Quando existe configuração em `user_module_access`, o dashboard aplica `ALL_LOCATIONS`, `SELECTED_LOCATIONS` e `OWN_ASSIGNMENTS` no servidor. `OWN_LEVEL` é tratado como deny-by-default porque não há relação hierárquica persistida no schema atual.
- As localidades selecionadas são resolvidas por `user_location_access_scopes`; não há tabela oficial de escopo direto por empresa nesta versão. A separação entre empresas continua garantida por organização, RLS e relacionamento mestre de localidades.
- Nenhum cliente ou chave `service_role` é usado para carregar os indicadores.

## Validação local

- Typecheck aprovado.
- ESLint direcionado aprovado.
- Testes de agregação e não-invenção de métricas aprovados.
- Homologação visual autenticada e publicação ainda pendentes.
- Teste de contrato de isolamento e escopo executado em `tests/operational-dashboard-security.test.ts`.
