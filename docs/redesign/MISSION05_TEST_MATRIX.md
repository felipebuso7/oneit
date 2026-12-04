# Missão 05 — Matriz de testes

| Área | Cenários | Estado |
|---|---|---|
| Autenticação | login, sessão expirada, recuperação | Não homologado em navegador real |
| Navegação | sidebar, rota ativa, teclado, mobile | Código revisado; renderização pendente |
| Formulários | validação, foco, erro, sucesso | Typecheck aprovado; E2E pendente |
| Operação | chamados, OS, agendamento, validação | Regressão automatizada parcial; E2E pendente |
| Field Service | jornada mobile, fotos, assinatura, checkout | Regressão automatizada parcial; E2E pendente |
| Financeiro | BM, RTO, valores e estados vazios | 3 contratos automatizados falhando; não homologado |
| Responsividade | 1440×1100, 1024×768, 390×844 | Pendente por bloqueio do navegador local |
| Acessibilidade | foco, labels, contraste, teclado | Inspeção estática parcial; renderização pendente |
| Performance | carregamento e interação | Não medido; não inventar métricas |

## Regra de interpretação

Build, typecheck ou commit não substituem teste funcional renderizado. Estados “não homologado” são bloqueios reais, não aprovação implícita.
