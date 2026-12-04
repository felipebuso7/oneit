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

## Validação local

- Typecheck aprovado.
- ESLint direcionado aprovado.
- Testes de agregação e não-invenção de métricas aprovados.
- Homologação visual autenticada e publicação ainda pendentes.
