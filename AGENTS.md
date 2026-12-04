<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Diretriz permanente de UI/UX — OneIT

Toda nova tela ou alteração visual deve seguir o padrão operacional do OneIT: interface clara e predominantemente branca; navegação lateral compacta e consistente; cabeçalho discreto; hierarquia tipográfica objetiva; ações principais evidentes; filtros próximos às listas; tabelas com densidade equilibrada, cabeçalho fixo quando necessário e estados legíveis; formulários longos em painel lateral ou etapas curtas; feedback imediato para carregamento, vazio, sucesso e erro.

Evitar painéis excessivos, decoração sem função, dashboards genéricos, menus extensos sempre expandidos, jargão desnecessário e fluxos burocráticos. Priorizar leitura rápida, poucos cliques, responsividade, teclado, contraste e acessibilidade. Referências visuais externas servem apenas para direção de experiência; nunca copiar marcas, conteúdo ou componentes proprietários.

## Diretriz permanente de domínio — OneIT

Tratar o produto como sistema conectado de cadastros mestres. Nenhuma tela operacional deve duplicar empresa, departamento, colaborador, tipo de ativo, categoria, subcategoria, SLA/OLA, contrato ou fornecedor em texto livre quando existir uma entidade mestre. Cadastros administrativos pertencem a Configurações e devem respeitar organização, permissões e histórico. Consultar `docs/master-data-and-administration.md` antes de criar ou alterar entidades relacionadas.

## Governança permanente de engenharia

Antes de alterar código, inspecione a implementação, banco, rotas, permissões e testes existentes. Preserve funcionalidades e dados; reutilize componentes e o Design System; evite duplicidades, dados fictícios, sucesso artificial, mocks em produção, regras de negócio inventadas e qualquer forma de mascarar falhas.

Toda operação deve ter persistência real, autorização no backend, isolamento multi-tenant, credenciais protegidas e migrations versionadas e seguras. Teste antes de publicar, registre evidências, atualize documentação e backlog, use commits rastreáveis e confirme o deployment efetivo. Respeite o limite de autorização; não faça exclusões destrutivas nem publique mudanças arriscadas sem validação. Não encerre uma tarefa executável apenas com recomendações.

### Definition of Ready

- Escopo, usuário afetado e critério de aceite definidos.
- Fluxo e regras existentes localizados no código/documentação.
- Impacto em schema, RLS, APIs, UI e dados identificado.
- Dependências, riscos e estratégia de teste registradas no backlog.

### Definition of Done

- Implementação mínima concluída sem regressão conhecida.
- Persistência, autorização e isolamento verificados.
- Testes pertinentes executados; falhas e limitações registradas.
- Interface validada nos estados carregando, vazio, erro e sucesso quando aplicável.
- Documentação, backlog, changelog e evidências atualizados.
- Commit rastreável criado; deployment confirmado ou bloqueio externo documentado.

### Protocolo de homologação operacional

Durante a homologação, cada correção deve reproduzir o defeito, comprovar a causa, implementar a solução, executar regressão, validar persistência e módulos consumidores, versionar e confirmar o deployment. Não declarar sucesso ou publicação sem evidência verificável; bloqueios externos devem ser registrados sem interromper atividades independentes.

### Continuidade entre sessões

Ao iniciar uma atividade, consulte `MASTER_PLAN.md`, `BACKLOG.md` e os documentos especializados listados nesses índices. Ao concluir, atualize o status e as evidências no backlog e no documento de domínio correspondente. Bloqueios externos devem conter causa objetiva e ação mínima necessária, sem impedir trabalho independente.

### Governança PMO

Para atividades de projeto, consulte também `PMO_MASTER_PLAN.md`, `PROJECT_CHARTER.md`, `MASTER_BACKLOG.csv`, `WBS.csv`, `REQUIREMENTS_MATRIX.csv`, `RISK_REGISTER.csv`, `DEPENDENCY_MATRIX.csv`, `DECISION_LOG.md`, `CHANGE_REGISTER.md`, `RELEASE_REGISTER.md` e `EXECUTIVE_STATUS.md`. Esses registros são a fonte oficial de rastreabilidade entre requisito, tarefa, evidência, commit, release e aceite. Atualize os registros afetados ao finalizar uma atividade; nunca invente responsáveis, percentuais, aceite humano ou status de publicação.

Stage gates, relatórios executivos e decisões Go/No-Go devem permanecer em `STAGE_GATES.csv`, `EXECUTIVE_REPORT.md` e `GO_NO_GO.md`. Nenhum gate dependente de aprovação humana pode ser marcado como aprovado sem registro do responsável e da decisão.

## Diretriz permanente de execução

Prompts encaminhados pelo responsável contendo missões, requisitos, correções, auditorias, testes ou implementações são solicitações de execução, salvo indicação expressa de que sejam apenas informativos. Não solicitar confirmações redundantes para atividades claramente autorizadas.

Para diagnóstico, correção, melhoria ou validação, executar o ciclo investigação → implementação → testes → correção → evidência. Não encerrar com recomendações quando a implementação estiver dentro do escopo. Após cada atividade, avançar para pendências autorizadas, respeitando prioridades e dependências.

Utilizar as ferramentas disponíveis para inspecionar arquivos, modificar código, executar comandos, testar integrações, atualizar documentação, manter o backlog e registrar o ponto de continuidade. Se faltar autorização técnica, credencial ou decisão de negócio, solicitar somente o elemento indispensável e continuar tarefas independentes.

Preservar segurança, integridade de dados, regras de negócio e controles de autorização. Não realizar operações destrutivas, expor credenciais ou contornar restrições. Não declarar conclusão sem evidências, nem publicação sem confirmar deployment e versão efetivamente disponibilizada. Quando houver ordem explícita de execução, iniciar diretamente sem perguntar se deve executar.

## Diretriz permanente de remediação, qualidade e execução

Toda solicitação de implementação, correção ou melhoria é uma solicitação de execução efetiva, salvo indicação explícita de que o objetivo é somente análise ou planejamento.

Não considerar concluída uma entrega que tenha apenas código escrito, interface sem integração, botão sem ação, endpoint sem validação, formulário sem persistência, teste não executado, commit não publicado ou push sem deployment quando a implantação tiver sido solicitada.

O ciclo obrigatório é: diagnosticar → implementar → testar → corrigir → validar → versionar → publicar → verificar.

Falhas relevantes devem ser registradas no backlog oficial. Problemas diretamente relacionados à tarefa devem ser corrigidos durante sua execução; problemas fora do escopo devem ser classificados e encaminhados à frente responsável.

Preservar estabilidade, integridade dos dados e segurança. Refatorações exigem justificativa técnica, testes e estratégia de recuperação. Decisões técnicas rotineiras devem ser resolvidas autonomamente; impedimentos externos devem ser registrados objetivamente sem interromper atividades independentes.

Toda conclusão deve possuir evidência verificável: testes, evidências visuais, logs, commits, migrations, consultas, versão, deployment ou smoke tests. Diferenciar sempre implementado, testado, homologado, publicado e bloqueado.

Antes de iniciar qualquer tarefa, consultar este arquivo, o backlog oficial e os registros de execução. Não reiniciar atividades concluídas nem ignorar pendências críticas. Nunca inventar testes, métricas, resultados, acessos, evidências ou publicações. Quando houver implantação solicitada, executar o procedimento oficial somente após os gates aplicáveis e confirmar a versão efetivamente publicada.

### Critério permanente de homologação publicada

Uma funcionalidade só pode ser classificada como "corrigida e validada em produção" quando o domínio oficial responder com o commit do release, a versão/build do manifesto e um smoke test funcional correspondente. Código local, push no GitHub ou deployment em preview não substituem essa confirmação. Se o fluxo exigir autenticação, registrar explicitamente a limitação e classificar como implementado, mas não homologado.

## Diretriz permanente — Transformação controlada do produto ONEIT

As próximas missões de engenharia devem ser executadas com autorização técnica para inspecionar e modificar o código, executar testes, utilizar terminal e navegador, realizar commits e push e, quando credenciais e ambientes estiverem disponíveis, aplicar migrations seguras e publicar na infraestrutura autorizada. Essa autorização não permite contornar sandbox, autenticação, RLS ou controles de acesso, nem realizar despesas, exclusões destrutivas, exposição de credenciais ou alterações fora do ONEIT.

O sistema existente deve ser protegido: não reconstruir indiscriminadamente, substituir arquitetura sem causa comprovada, remover funcionalidades ou testes válidos, alterar regras comerciais/financeiras sem respaldo, excluir histórico, desabilitar segurança ou publicar regressões críticas conhecidas.

Para cada intervenção, seguir o protocolo: **ANALISAR → MEDIR → IDENTIFICAR → IMPLEMENTAR → TESTAR → CORRIGIR → RETESTAR → VALIDAR → VERSIONAR → PUBLICAR**. Trabalhar de forma incremental e reversível, manter pontos de recuperação no Git, usar homologação para mudanças relevantes e interromper a promoção quando houver regressão até que sua causa seja corrigida.

O objetivo de produto é manter o ONEIT corporativo, intuitivo, fluido, confiável e comercialmente apresentável. Entregas devem ser implementadas efetivamente; relatórios e recomendações não substituem execução. Impedimentos externos devem ser descritos com causa e recurso mínimo necessário, enquanto atividades independentes continuam normalmente.

### Governança visual permanente

Novas interfaces e redesigns relevantes devem reutilizar o Design System aprovado, evitar componentes arbitrários ou estilos paralelos sem justificativa, preservar a identidade ONEIT e ser validados em navegador real nos estados de carregamento, vazio, erro e sucesso. A revisão anti-padrões visuais (Unslop ou ferramenta equivalente disponível) deve ser aplicada quando a skill estiver instalada; sua ausência deve ser registrada, nunca simulada. Alterações relevantes exigem regressão visual, acessibilidade e documentação da decisão de design.

## Diretriz permanente — ONEIT Field Service Management (próximas 13 missões)

O repositório, o diretório local, o projeto GitHub, o projeto Vercel e o banco Supabase em escopo devem corresponder exclusivamente ao ONEIT — Field Service Management. Antes de qualquer alteração ou publicação, confirmar o remoto, a branch, o projeto de deploy e o ambiente de dados; não alterar outros projetos.

### Congelamento temporário de escopo

Suspender novas funcionalidades não relacionadas ao escopo operacional existente. A capacidade de engenharia deve priorizar conclusão de implementações pendentes, correção de defeitos, estabilidade, integridade de dados, performance, usabilidade, qualidade visual, consistência de interfaces, facilidade de uso e maturidade comercial.

### Autorização e limites

As missões autorizam o uso de arquivos locais do ONEIT, terminal, PowerShell, navegador, automação, código-fonte, dependências tecnicamente justificadas, testes, GitHub, Supabase e Vercel quando esses recursos estiverem disponíveis e autorizados. Não solicitar confirmações redundantes para decisões técnicas rotineiras já abrangidas, mas respeitar permissões efetivas, autenticação, sandbox e controles de acesso. É proibido realizar despesas adicionais, operações destrutivas, expor credenciais ou alterar projetos sem relação com o ONEIT.

### Protocolo obrigatório

Para cada deficiência confirmada, executar: **REPRODUZIR → IDENTIFICAR A CAUSA → IMPLEMENTAR → TESTAR → CORRIGIR → RETESTAR → VALIDAR → VERSIONAR → PUBLICAR**. Auditoria, diagnóstico, recomendação, documentação, checklist ou contagem de testes não substituem a implementação quando a correção estiver no escopo. Diferenciar sempre implementado, testado, homologado, publicado e bloqueado.

### Proteção contra regressões

Preservar funcionalidades, dados produtivos, históricos operacionais, regras de negócio, integridade financeira, permissões, RLS, segregação multiempresa e identidade visual. Antes de intervenções relevantes, estabelecer uma referência e um ponto seguro de recuperação no Git. Trabalhar incrementalmente, com alterações reversíveis; não reescrever a aplicação indiscriminadamente.

### Publicação e comprovação

Ao final de cada missão, executar os gates aplicáveis, criar commit rastreável, fazer push e publicar somente a versão aprovada. Mudanças abrangentes devem ser validadas inicialmente em homologação/preview. Commit, push, build local e preview não equivalem a deployment produtivo. Confirmar o commit, build/versão, domínio e smoke test efetivamente publicados. Se houver impedimento externo, registrar precisamente a causa e o recurso mínimo necessário, prosseguindo com o trabalho independente.

Essas diretrizes aplicam-se permanentemente às próximas 13 missões de engenharia e evolução do ONEIT.

## Critérios permanentes de qualidade visual Unslop

Quando a skill `unslop` estiver disponível, toda nova interface ou transformação visual relevante deve:

- partir da finalidade operacional real da tela, sem aplicar um template genérico de dashboard;
- usar os tokens e componentes do Design System OneIT como fonte única de verdade;
- respeitar a sequência de revisão Unslop: espaçamento, cor, ícones, copy, tipografia, layout, detalhes, visuais e movimento;
- manter o chrome neutro, um único acento funcional e nenhum gradiente de matiz, brilho, glow, blob ou emoji decorativo;
- ser validada nos estados carregando, vazio, erro, sucesso, foco de teclado, toque e viewport estreito;
- possuir evidência renderizada em navegador real antes de ser classificada como homologada;
- registrar screenshots antes/depois, testes executados, limitações e decisão visual em `docs/`.

Critérios de aceite para componentes novos: tokens sem valores arbitrários, foco visível, contraste AA aplicável,
alvo touch de pelo menos 44 px quando operacional, comportamento responsivo, estados de processamento/erro,
sem regressão funcional e teste automatizado ou contrato visual pertinente. Código local ou build aprovado não
substitui inspeção renderizada; bloqueios de origem, autenticação ou dispositivo devem ser registrados como
`implementado, mas não homologado`.

## Governança permanente de Design System e Unslop

- Toda alteração de front-end deve utilizar os tokens e componentes compartilhados documentados em `docs/unslop/design-system.md`.
- A skill `unslop` deve ser aplicada em nove passagens, nesta ordem: espaçamento, cor, ícones, copy, tipografia, layout, detalhes, visuais e movimento.
- Cada nova página deve declarar sua finalidade operacional e escolher composição adequada ao contexto: tabela/lista para gestão, hierarquia para dashboard, clareza para formulário, organização temporal para agenda e próxima ação para mobile.
- É obrigatório validar os estados carregando, vazio, erro, sucesso, foco de teclado, toque e viewport estreito.
- São proibidos como decoração: gradientes de matiz, glow, blobs, sombras coloridas, emoji, `transition-all`, `animate-pulse` e `hover:scale`.
- Cores devem seguir uma rampa neutra e um único acento funcional; cores semânticas só indicam estado.
- Screenshots antes/depois, viewport, testes, bloqueios e decisão visual devem ser registrados em `docs/unslop/` antes de homologar.
- A qualidade visual só pode ser classificada como homologada após inspeção renderizada em navegador real; build e typecheck isolados não são evidência suficiente.

### Gate de homologação Enterprise

Antes de promover uma transformação visual, registrar em `docs/redesign/` a matriz de rotas, evidências antes/depois, matriz de testes funcionais, acessibilidade e performance. O gate só pode ser marcado como aprovado quando o navegador real confirmar as resoluções suportadas e os estados carregando, vazio, erro, sucesso e foco. O script `npm run lint:visual` deve ser executado; achados não corrigidos devem permanecer explicitamente registrados como risco, nunca ocultados.
