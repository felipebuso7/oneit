# Filtro compacto do dashboard

Direção visual aplicada pelo passe Unslop:

- Produto: leitura rápida da operação Field Service para gestores.
- Caráter: calmo, preciso e institucional.
- Mundo: sala de controle operacional, com superfícies neutras e azul ONEIT como acento.
- Momentos: a competência corrente e os indicadores do período.
- Assinatura: filtros avançados recolhidos, com contagem discreta de filtros ativos.

O `FilterForm` agora mantém competência e atualização visíveis, enquanto os demais campos ficam em painel acessível. O painel usa foco ao abrir, fecha com Escape ou clique externo, retorna o foco ao gatilho e preserva os mesmos parâmetros GET, consultas e regras de cálculo.

Validações: typecheck, ESLint direcionado e diff check. A homologação renderizada em navegador deve conferir desktop, mobile, teclado, estado vazio e erro de período antes da promoção.
