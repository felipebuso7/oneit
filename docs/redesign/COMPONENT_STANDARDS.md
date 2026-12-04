# Padrões de componentes

| Componente | Decisão funcional | Estados mínimos |
|---|---|---|
| Sidebar/header | contexto e navegação sem ruído | ativo, foco, mobile, colapsado |
| Breadcrumb | orientação hierárquica | truncamento, foco |
| Button | uma ação principal por contexto | default, hover, focus, loading, disabled, erro |
| Input/select | entrada previsível e validável | vazio, preenchido, foco, erro, disabled |
| Data table | leitura operacional densa | hover, seleção, ordenação, vazio, loading |
| Filter bar | reduzir ruído sem esconder contexto | fechado, aberto, ativo, alterado |
| Agenda | relação entre tempo e recurso | livre, ocupado, conflito, indisponível |
| Dashboard | interpretação, não decoração | dados, sem dados, erro, atualização |
| Modal/drawer | decisão contextual | aberto, foco preso, Escape, confirmação |
| Notification | feedback acionável | sucesso, erro, aviso, persistente |
| Skeleton/empty/error | transparência de estado | carregando, vazio, erro, retry |

Nenhum componente deve adicionar sombra, badge, borda ou ícone sem função explicável.
