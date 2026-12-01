# Relatório de sinais Unslop

| Sinal | Local | Impacto | Tratamento |
|---|---|---:|---|
| Componentes paralelos de navegação | `src/components/portal-sidebar*.tsx` | alto | consolidar após validação de permissões |
| Valores Tailwind locais | páginas demo e formulários | médio | migrar para tokens |
| Hierarquia variável de tabelas | módulos administrativos | alto | usar `OneitDataTable` |
| Cards com densidade desigual | dashboards e estados | médio | ajustar por finalidade |
| Loading animado | anexos do parceiro | baixo | manter durante carregamento real |
| Copy técnica | fluxos operacionais | médio | revisar por perfil |
| Navegação mobile a validar | portal e agenda | alto | teste em viewport/dispositivo |

Não foram encontradas evidências de gradientes cromáticos obrigatórios, glows ou emojis decorativos nos componentes centrais revisados.
