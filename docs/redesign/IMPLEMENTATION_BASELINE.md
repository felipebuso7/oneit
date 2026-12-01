# Redesign implementation baseline

## Branch and rollback

- Branch: `feat/redesign-visual-architecture`
- Base commit: `2139873` (`docs: define creative directions and OneIT design system proposal`)
- Rollback: `git switch feat/unslop-design-system` ou retornar ao commit `2139873` antes de promover alterações.

## Escopo preservado

Não foram alterados contratos de API, schema, migrations, autenticação, autorização, RLS, integrações,
regras financeiras ou estados operacionais.

## Arquitetura aplicada

- `src/app/globals.css`: tokens semânticos e primitives visuais existentes como fonte única.
- `src/components/oneit/index.ts`: ponto único de exportação.
- `src/components/oneit-field.tsx`: campo acessível, input, select e textarea baseados nos tokens.
- `OneitButton`: variantes e estados compartilhados preservados.

## Gates executados

Serão executados nesta branch: lint de UI, typecheck, contrato do Design System, testes unitários e build.
Inspeção visual em navegador real e screenshots dependem da política de origem/autorização do navegador.

## Estado

Implementação estrutural inicial concluída. Ainda não publicada; a promoção exige homologação visual e
regressão funcional conforme os critérios da missão.
