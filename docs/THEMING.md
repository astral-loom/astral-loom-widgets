# Theming Guide

Every widget is styled with CSS custom properties prefixed `--loom-`. Nothing is
hard-coded: override a token once on any ancestor and every widget below it
follows.

```tsx
<div style={{ '--loom-accent': '#0ea5e9' } as React.CSSProperties}>
  <BalanceCard publicKey={publicKey} />
</div>
```

Light values live on `:root`; dark values live on `[data-loom-theme='dark']`.
Both blocks ship in `astral-loom-widgets/styles.css`, so the dark theme needs no
extra import.

## Token catalog

### Surfaces and text

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--loom-bg` | `#ffffff` | `#0f172a` | Base page/panel background, contrast surface for hover states. |
| `--loom-surface` | `#f8fafc` | `#1e293b` | Cards, table headers, button fills. |
| `--loom-border` | `#e2e8f0` | `#334155` | Borders, dividers, table rules. |
| `--loom-text` | `#1a202c` | `#f1f5f9` | Primary text. |
| `--loom-text-muted` | `#64748b` | `#94a3b8` | Secondary text, labels, issuer keys. |

### Accent and interaction

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--loom-accent` | `#4f46e5` | `#6366f1` | Primary buttons, links, focus rings. |
| `--loom-accent-hover` | `#4338ca` | `#818cf8` | Hover/active state of accent elements. |

### Semantics

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--loom-success` | `#15803d` | `#4ade80` | Incoming amounts, success badges. |
| `--loom-success-bg` | `#dcfce7` | `#14532d` | Success badge background. |
| `--loom-danger` | `#b91c1c` | `#f87171` | Error text and error borders. |
| `--loom-danger-bg` | `#fee2e2` | `#450a0a` | Error box background. |

### Shape and typography

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--loom-radius` | `10px` | inherited | Corner radius of cards, inputs, error boxes. |
| `--loom-font` | `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` | inherited | Base font stack. |

## Dark mode

Add `data-loom-theme="dark"` to any ancestor. Nesting is fine as long as the
attribute sits above the widgets:

```tsx
<section data-loom-theme="dark">
  <BalanceCard publicKey={publicKey} />
  <TransactionHistory publicKey={publicKey} />
</section>
```

To follow the operating system instead, set the attribute from a media query:

```tsx
const prefersDark =
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

<main data-loom-theme={prefersDark ? 'dark' : 'light'}>…</main>;
```

Guard the `window` access: widgets themselves are SSR-safe, but this snippet is
not.

## Brand palette

Override the accent pair to match a product palette; keep the ratio between the
two so hover states stay visible.

```css
:root {
  --loom-accent: #0ea5e9;
  --loom-accent-hover: #0284c7;
  --loom-radius: 4px;
  --loom-font: 'Inter', system-ui, sans-serif;
}
```

## Tailwind integration

Point your Tailwind theme at the tokens so utility classes and widgets share one
palette:

```js
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        loom: {
          bg: 'var(--loom-bg)',
          surface: 'var(--loom-surface)',
          border: 'var(--loom-border)',
          text: 'var(--loom-text)',
          muted: 'var(--loom-text-muted)',
          accent: 'var(--loom-accent)',
          success: 'var(--loom-success)',
          danger: 'var(--loom-danger)',
        },
      },
      borderRadius: { loom: 'var(--loom-radius)' },
      fontFamily: { loom: 'var(--loom-font)' },
    },
  },
};
```

Then `bg-loom-surface text-loom-text border-loom-border` matches a widget placed
beside it. Keep Tailwind's preflight enabled: the widgets rely on border-box
sizing.

## RTL and internationalisation

Layouts are flex/grid based, so they mirror automatically under
`dir="rtl"`. Two things still need attention:

- Numbers, asset codes and keys are rendered in `<code>`/monospace elements;
  add `direction: ltr; unicode-bidi: isolate;` to `.loom-tx-table td`,
  `.loom-balance-amount` and `.loom-qr-dest-value` if your locale flips them.
- Amount signs (`+`/`-`) are part of the text, not a pseudo-element, so they keep
  their position under bidi. Wrap the table in a `dir="ltr"` element if you need
  the original column order.

```css
[dir='rtl'] .loom-balance-amount,
[dir='rtl'] .loom-qr-dest-value,
[dir='rtl'] .loom-tx-table td {
  direction: ltr;
  unicode-bidi: isolate;
}
```

Dates come from `toLocaleDateString(undefined, …)` inside the effect, so they
follow the host locale without breaking hydration.

## Density

Widgets use rem-based padding, so scaling the root font size compacts or relaxes
the whole set:

```css
:root {
  font-size: 14px; /* compact */
}
```

For a per-widget override, change the radius and the base font only:

```css
.dense-panel .loom-balance-card,
.dense-panel .loom-tx-history {
  --loom-radius: 6px;
  --loom-font: 0.875rem/1.4 system-ui, sans-serif;
}
```

## High contrast

Two recipes: keep the light surfaces and strengthen the ink, or invert into a
near-black theme.

```css
/* Stronger ink, still light */
.hc-light {
  --loom-text: #000000;
  --loom-text-muted: #1f2937;
  --loom-border: #000000;
  --loom-accent: #1d4ed8;
  --loom-danger: #7f1d1d;
}

/* Near-black, still readable */
.hc-dark {
  --loom-bg: #000000;
  --loom-surface: #111111;
  --loom-border: #ffffff;
  --loom-text: #ffffff;
  --loom-text-muted: #e5e7eb;
  --loom-accent: #93c5fd;
  --loom-success: #86efac;
  --loom-danger: #fca5a5;
}
```

Focus rings are drawn from `--loom-accent` with a 2px offset, so a high-contrast
accent keeps keyboard navigation visible. Error and status regions already use
`role="alert"` / `role="status"`, so colour is never the only signal.

Also honour `prefers-reduced-motion` if you add transitions on top:

```css
@media (prefers-reduced-motion: reduce) {
  .loom-copy-btn,
  .loom-load-more-btn {
    transition: none;
  }
}
```
# Theming and Tailwind CSS

Astral Loom widgets use CSS custom properties with the `--loom-*` prefix. Override these tokens on a parent element to theme a subtree, or set `data-loom-theme="dark"` to apply the built-in dark palette:

```tsx
<div data-loom-theme="dark">
  <BalanceCard publicKey={publicKey} network="testnet" />
</div>
```

The built-in light and dark palettes are defined in the widget stylesheet. Your own token declarations can override either palette:

```css
.wallet-panel {
  --loom-accent: #7c3aed;
  --loom-radius: 14px;
}
```

## Tailwind CSS v4

Install the widgets stylesheet as usual and import the optional preset in your app CSS:

```css
@layer loom, theme, base, components, utilities;
@import "tailwindcss";
@import "astral-loom-widgets/styles.css";
@import "astral-loom-widgets/tailwind-preset.css";
```

Keep the layer-order declaration before Tailwind's imports. Widget defaults are in the `loom` layer, while Tailwind utilities are later in the cascade. This lets utility classes passed via a widget's `className` override defaults without `!important`:

```tsx
<BalanceCard
  publicKey={publicKey}
  network="testnet"
  className="m-0 bg-loom-surface p-4"
/>
```

`tailwind-preset.css` maps the widget color tokens into Tailwind's theme namespace, including `bg-loom-bg`, `bg-loom-surface`, `border-loom-border`, and `text-loom-text`. Use `--loom-*` custom properties directly for non-color values such as radius and font.

The preset is optional and only targets Tailwind CSS v4. Without it, widgets continue to use their normal stylesheet and `--loom-*` tokens.

## Tailwind CSS v3

The v4 preset is not compatible with v3. To preserve cascade precedence, put this layer order declaration before Tailwind's directives:

```css
@layer loom, base, components, utilities;
```

Import `astral-loom-widgets/styles.css` in your app and then use Tailwind utilities in a widget's `className`.

Focus ring tokens: `--loom-focus-ring-width`, `--loom-focus-ring-color`, `--loom-focus-ring-offset`.

### Density Tokens (`data-loom-density`)

| Token | Default (`comfortable`) | `compact` |
|---|---|---|
| `--loom-pad-card` | `1.25rem` | `0.75rem` |
| `--loom-pad-row` | `0.75rem` | `0.45rem` |
| `--loom-font-size-base` | `0.9375rem` | `0.8125rem` |
| `--loom-gap` | `0.75rem` | `0.5rem` |
