# Relatório de sinais de AI Design Slop

| Sinal | Evidência | Criticidade | Tratamento |
|---|---|---:|---|
| Chrome paralelo | três sidebars | alta | convergir após matriz de permissões |
| Classes locais repetidas | páginas demo e formulários | média | consumir tokens/componentes |
| Densidade desigual | dashboards, filas e SGSTI | alta | escolher tabela, lista ou composição pela finalidade |
| Uppercase rastreado | telas legadas | média | sentence case e três papéis de texto |
| Cantos/pills em excesso | contagens e status | média | raio por função; pills somente semânticos |
| Hover com escala | galeria de evidências | baixa | superfície/opacidade, sem zoom |
| Copy técnica redundante | fluxos operacionais | média | instruções curtas e ação seguinte explícita |

## Sinais já eliminados no núcleo

- Gradientes cromáticos globais: 0.
- `transition-all`: 0.
- `animate-pulse`: removido do placeholder de anexos.
- Emojis decorativos detectados: 0.

`rounded-full` em status/dots e cores semânticas foram mantidos quando carregam significado operacional. A classificação final exige inspeção renderizada por rota.
