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
