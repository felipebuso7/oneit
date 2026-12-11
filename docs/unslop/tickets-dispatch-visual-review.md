# Revisão visual Unslop — Chamados e Agendamento de OS

## Direção

- **Produto:** ONEIT organiza chamados, ordens de serviço e visitas técnicas para equipes de operação.
- **Caráter:** técnico, calmo e objetivo.
- **Mundo:** central de operações ligada ao trabalho em campo.
- **Momentos:** situação persistida do chamado e confirmação do agendamento.
- **Assinatura:** uma linha discreta de estado conduz à próxima ação operacional.

## Achados e mudanças por passagem

1. **Espaçamento:** filtros, cabeçalhos e controles agora usam passos de 4px; listas continuam densas e os alvos de toque têm no mínimo 44px em telas estreitas.
2. **Cor:** superfícies neutras; azul ONEIT para ações e links; cores funcionais reservadas aos estados. Removido o uso de verde genérico em todo chamado aberto.
3. **Ícones:** não havia ícones decorativos nestes fluxos; nenhum foi introduzido.
4. **Texto:** rótulos existentes foram mantidos; ServiceNow, FSM, OS e WhatsApp continuam como nomes/siglas operacionais reconhecidos. Não foram adicionados textos promocionais.
5. **Tipografia:** títulos, metadados e ações usam os tokens tipográficos ONEIT, com números tabulares em identificadores e contagens.
6. **Layout:** Chamados mantém lista operacional sem transformar cada linha em um painel. Agendamento conserva a fila e o painel de planejamento, com a mesma escala de borda e controles.
7. **Detalhes:** “Agendado”, “Atribuído”, “Aguardando validação”, “Encerrado”, “Concluído” e “Cancelado” têm tratamentos semânticos distinguíveis. A ação destrutiva segue contextual e discreta.
8. **Visuais:** identidade, logo e cores institucionais foram preservados; não foram adicionados gradientes, sombras fortes, imagens ou ícones decorativos.
9. **Movimento:** transições limitadas a cor/superfície/borda; removida a translação ao passar o cursor nas ações destas duas telas.

## Escopo preservado

Sem mudanças em consulta, autorização, tenant, regras de ação, payloads, rotas, persistência, OS, RTO ou histórico. As ações operacionais continuam baseadas no estado retornado pelo servidor.

## Validação e limites

- Contratos direcionados: 5 arquivos, 16 testes aprovados (`vitest`).
- Typecheck (`next typegen && tsc --noEmit`) aprovado; ESLint direcionado aos arquivos alterados aprovado.
- `lint:visual`: executado; sem bloqueio, com dois avisos preexistentes fora do escopo (`hover:scale` na demo e `animate-pulse` em estilo global).
- `git diff --check` aprovado. Renderização autenticada e screenshots antes/depois não foram feitos: não há configuração Supabase local disponível; a mudança não está homologada visualmente em navegador.
- Build de produção (`npm run build`): aprovado após limpar apenas `.next` e executar com permissão ampliada; o pipeline gerou 205 páginas. Publicação ainda pendente.\n- Lint global: falhou em 45 erros/11 avisos em módulos alheios às telas; lint dos arquivos alterados passou. Não alterei módulos fora do escopo.
