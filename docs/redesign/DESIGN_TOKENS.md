# Design tokens — proposta para aprovação

```css
:root {
  --ds-canvas: #f5f7fa;
  --ds-surface: #ffffff;
  --ds-raised: #edf1f5;
  --ds-content-primary: #10202b;
  --ds-content-secondary: #4e6472;
  --ds-content-muted: #70818c;
  --ds-border-subtle: rgb(16 32 43 / 10%);
  --ds-brand-structure: #062c59;
  --ds-action: #075985;
  --ds-action-strong: #0b4b78;
  --ds-action-warm: #f36c21;
  --ds-success: #18794e;
  --ds-warning: #9a6700;
  --ds-danger: #b42318;
  --ds-info: #1769aa;
  --ds-focus: 0 0 0 3px rgb(7 89 133 / 24%);
  --ds-space-1: 4px; --ds-space-2: 8px; --ds-space-3: 12px;
  --ds-space-4: 16px; --ds-space-5: 20px; --ds-space-6: 24px;
  --ds-space-8: 32px; --ds-space-10: 40px; --ds-space-12: 48px;
  --ds-radius-control: 8px; --ds-radius-card: 12px; --ds-radius-panel: 16px;
  --ds-elevation-1: 0 1px 3px rgb(16 32 43 / 8%);
  --ds-elevation-2: 0 8px 24px rgb(16 32 43 / 6%);
}
```

Tipografia: 12/16 meta, 14/20 corpo secundário, 15/22 navegação, 20/28 subtítulo, 28/34 título; pesos 400, 500 e 600. Números usam `tabular-nums`.

Ícones: uma biblioteca linear, 16–18px, stroke 1.5, mesma caixa e gap 8px. Motion: 120–180ms para feedback e 160–220ms para overlays, somente cor, superfície, opacity e transform.
