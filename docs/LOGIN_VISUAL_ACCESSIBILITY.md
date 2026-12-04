# Login — decisão visual e validação

## Direção

- Produto: acesso corporativo ao ONEIT para gestores e equipes de operação.
- Caráter: preciso, calmo e confiável.
- Mundo: sala de controle ligada à execução de campo.
- Momentos: azul institucional no contexto e laranja ONEIT na linha de rota.
- Assinatura: linha de rota com pontos de operação.

## Implementação

- Superfície do formulário branca, com borda neutra e sombra curta.
- Fundo sem gradiente, glow ou transparência decorativa.
- Logo colorido no painel claro e logo branco no contexto azul institucional.
- Inputs de 44px, texto grafite, autofill legível e foco azul de 2px com anel.
- Senha com mostrar/ocultar acessível e botão de submit com estado pending.
- Recuperação de senha alinhada ao mesmo padrão sem alterar a server action.

## Validação

- Typecheck: aprovado.
- ESLint direcionado: aprovado.
- Contrato visual/acessibilidade: 2 testes aprovados.
- Renderização em navegador real: pendente; o ambiente local falhou em `EPERM` no `.next`/`webpackBuildWorker`, portanto a alteração está implementada e versionada, mas não homologada visualmente.

Commit: `7c19007`.
