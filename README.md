<div align="center">
  <h1>🧩 Astral Loom Widgets</h1>
  <p><strong>Embeddable, themeable React UI components for Stellar &amp; Soroban dApps.</strong></p>

  [![npm version](https://img.shields.io/npm/v/astral-loom-widgets.svg)](https://www.npmjs.com/package/astral-loom-widgets)
  [![CI](https://github.com/astral-loom/astral-loom-widgets/actions/workflows/ci.yml/badge.svg)](https://github.com/astral-loom/astral-loom-widgets/actions/workflows/ci.yml)
  [![CodeQL](https://github.com/astral-loom/astral-loom-widgets/actions/workflows/codeql.yml/badge.svg)](https://github.com/astral-loom/astral-loom-widgets/actions/workflows/codeql.yml)
  [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
  [![Telegram](https://img.shields.io/badge/Telegram-Join%20Chat-2CA5E0?logo=telegram&logoColor=white)](https://t.me/+G91vPNmPa-diM2U8)

  🌐 Live Demo: https://astral-loom-widgets.vercel.app
</div>

---

## 📖 Overview

`astral-loom-widgets` provides drop-in React components (`react >= 18`) for displaying live Stellar Horizon data, SEP-0007 QR payment requests, asset badges, and Soroban smart contract simulation forms. All components support CSS custom properties (`--loom-*`) and dark mode (`data-loom-theme="dark"`).

### 🧩 Components

| Component | Description |
|---|---|
| `<BalanceCard />` | Fetches live XLM, issued-asset, and liquidity-pool balances from Horizon with `StrKey` validation, copy-to-clipboard, and safe unmount cleanup. |
| `<TransactionHistory />` | Renders live payment and account-creation operations with directional badges (`Receive`, `Send`, `Account Created`, `Account Funded`) and cursor-based **Load More** pagination. |
| `<QRPaymentRequest />` | Generates spec-compliant **SEP-0007** (`web+stellar:pay`) QR codes with `StrKey` validation, `assetIssuer` enforcement for non-native assets, `MEMO_TEXT` encoding, and 28-byte memo validation. |
| `<AssetBadge />` | Displays native XLM (inline SVG) or issued assets with truncated issuer keys, anti-spoofing native detection, and graceful icon fallbacks. |
| `<PaymentForm />` | Send-payment composer with `G...`/`M...` destination validation, asset selection, 7-decimal amount and spendable-balance checks, reserve-aware XLM **Max**, and text/id/hash/return memo support. |
| `<SorobanContractUI />` | Interactive form for simulating Soroban smart contract calls with typed arguments (`address:`, `symbol:`, `u32:`, `i128:`, etc.), `scValToNative` BigInt-safe decoding, and restore detection. |
| `<SacTokenCard />` | Reads SAC token metadata and optional account balance / spender allowance through Soroban RPC, deriving contract IDs for native XLM and classic issued assets and formatting balances exactly with `BigInt`. |
| `<PortfolioDashboard />` | Watch-only, multi-account dashboard: a keyboard-accessible account switcher over a responsive grid of `<BalanceCard />`, `<TransactionHistory />` and a toggleable `<QRPaymentRequest />` receive drawer. |
| `<SorobanStorageViewer />` | Inspects instance, persistent, and temporary contract storage entries via Soroban RPC `getLedgerEntries`, with decoded values, TTL progress, and remaining ledgers/days until archival. |
| `<AmountInput />` | Precision-safe amount field with 7-decimal enforcement, BigInt min/max validation, a Max button, asset badge, and live fiat preview. |
| `<PortfolioSummaryCard />` | Aggregated multi-asset portfolio card with pluggable fiat pricing (`priceProvider`), allocation bars, and a zero-balance toggle. Without a price provider it shows a balance-only summary sorted by balance. |
| `<FriendbotFaucetButton />` | Drop-in Testnet / Futurenet Friendbot funding button (mainnet is rejected) with `StrKey` validation, abort-on-unmount, friendly "already funded" and error messages, and a configurable cooldown. |
| `<LoomErrorBoundary />` | Themed React error boundary that keeps a widget crash from taking down the host app. Supports a custom `fallback` (node or render function), an `onError` reporting hook, and `resetKeys` auto-recovery, with a default `role="alert"` card and **Try Again** button. |

### 🌍 Ecosystem Architecture

Astral Loom is a modular suite of three independently installable packages built on `@stellar/stellar-sdk`:

```mermaid
flowchart TD
    Stellar[Stellar Network]
    Horizon[Horizon API]
    Soroban[Soroban RPC]

    Stellar --- Horizon
    Stellar --- Soroban

    SDK(("@stellar/stellar-sdk"))
    Horizon --> SDK
    Soroban --> SDK

    subgraph Astral Loom Ecosystem
        Kit[astral-loom-kit<br/>TypeScript SDK]
        CLI[astral-loom-cli<br/>Developer CLI]
        Widgets[astral-loom-widgets<br/>React UI Components]
    end

    SDK --> Kit
    SDK --> CLI
    SDK --> Widgets

    classDef official fill:#e3f2fd,stroke:#1565c0,stroke-width:2px,color:#000
    classDef loom fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px,color:#000

    class SDK official
    class Kit,CLI,Widgets loom
```

---

## 🚀 Quick Start

### 1. Installation

```bash
npm install astral-loom-widgets @stellar/stellar-sdk react react-dom
```

Import the stylesheet once at your app entry point:

```tsx
import 'astral-loom-widgets/styles.css';
```

### 2. Usage

```tsx
import 'astral-loom-widgets/styles.css';
import {
  BalanceCard,
  TransactionHistory,
  QRPaymentRequest,
  AssetBadge,
  SorobanContractUI,
  PaymentForm,
  AmountInput,
  FriendbotFaucetButton,
} from 'astral-loom-widgets';

export function WalletDashboard({ publicKey, contractId }: { publicKey: string; contractId: string }) {
  return (
    <div data-loom-theme="dark">
      <AssetBadge assetCode="XLM" />
      <BalanceCard publicKey={publicKey} network="testnet" />
      <TransactionHistory publicKey={publicKey} network="testnet" limit={10} />
      <QRPaymentRequest destination={publicKey} amount="25" memo="Invoice #42" />
      <SorobanContractUI contractId={contractId} network="testnet" />
      <PaymentForm
        sourcePublicKey={publicKey}
        network="testnet"
        onSubmit={async (payload) => {
          // Build, sign and submit the payment with your wallet flow.
          console.log(payload);
        }}
      />
      <AmountInput assetCode="XLM" maxAmount="100" fiatRate={0.12} />
      <FriendbotFaucetButton publicKey={publicKey} network="testnet" cooldownMs={30000} />
    </div>
  );
}
```

To watch several accounts at once, drop in `<PortfolioDashboard />`. Switching accounts updates the balances, history and receive QR together. It uses two columns when it is at least 720px wide and one column below that.

```tsx
import { PortfolioDashboard } from 'astral-loom-widgets';

<PortfolioDashboard
  accounts={[
    { publicKey: 'GABC...', label: 'Treasury' },
    { publicKey: 'GXYZ...', label: 'Savings' },
  ]}
  network="testnet"
  showQrReceive
  onAccountChange={(account, index) => console.log('Now viewing', account.publicKey, index)}
/>;
```

### 3. Theming

Override any CSS custom property (`--loom-bg`, `--loom-surface`, `--loom-border`, `--loom-text`, `--loom-accent`, etc.) or add `data-loom-theme="dark"` to any parent container.

To generate overrides in code, use the theme helpers:

```tsx
import { buildLoomThemeCss, loomThemeStyle } from 'astral-loom-widgets';

const overrides = { '--loom-accent': '#ff0066', '--loom-radius': '4px' };
buildLoomThemeCss(overrides); // ':root {\n  --loom-accent: #ff0066;\n  --loom-radius: 4px;\n}\n'
<div style={loomThemeStyle(overrides) as React.CSSProperties}>{/* widgets */}</div>;
```

Try it live in the [Widget Playground](examples/demo-app/), which has a Theme Customizer with a **Copy CSS** button.
### 4. Large Accounts

For accounts with hundreds of trustlines or operations, turn on list virtualization. Only the rows scrolled into view (plus a small buffer) are mounted, inside a keyboard-focusable scroll region of `maxHeight` pixels. Screen readers still hear the full size through `aria-setsize` / `aria-posinset` (balances) and `aria-rowcount` / `aria-rowindex` (transactions). Without `virtualized`, every row renders exactly as before.

```tsx
<BalanceCard publicKey={publicKey} virtualized maxHeight={320} />
<TransactionHistory publicKey={publicKey} limit={100} virtualized maxHeight={480} />
```
### 4. Documentation

- **[Component API reference](docs/COMPONENTS.md)**: every prop, default value, usage example, and error state for each widget.
- **[Theming guide](docs/THEMING.md)**: complete `--loom-*` token catalog, dark-mode recipes, Tailwind integration, RTL, density, and high-contrast setups.
See [Accessibility and WCAG 2.2 AA guidance](docs/ACCESSIBILITY.md) for widget semantics, keyboard behavior, theme contrast requirements, and automated axe-core checks.
### 4. Tailwind CSS

Widget styles are placed in the `loom` cascade layer so Tailwind utilities can override widget defaults on elements that accept `className`, without `!important`. For Tailwind CSS v4, import the optional token mapping alongside the widget stylesheet:

```css
/* app.css */
@layer loom, theme, base, components, utilities;
@import "tailwindcss";
@import "astral-loom-widgets/styles.css";
@import "astral-loom-widgets/tailwind-preset.css";
```

The preset maps `--color-loom-*` theme values to the widget's `--loom-*` tokens, making utilities such as `bg-loom-surface`, `text-loom-text`, and `border-loom-border` available. The layer-order declaration should precede Tailwind's imports so utilities remain later in the cascade. The preset is optional; the widget stylesheet works without Tailwind.

For Tailwind CSS v3, no preset is needed. Declare `@layer loom, base, components, utilities;` before Tailwind's directives/styles to ensure utilities follow the widget layer.

See [Tailwind CSS theming](docs/THEMING.md) for additional examples.
### 4. Bring your own SDK client

`<BalanceCard />` and `<TransactionHistory />` accept an optional `horizonServer`, and `<SorobanContractUI />` an optional `sorobanServer`. Pass one to reuse a pre-configured client (an authenticated proxy, custom headers, or a client shared with the rest of your app) instead of having the widget build its own. Without it, `horizonUrl` / `rpcUrl` and then `NETWORK_PRESETS[network]` are used as before.

```tsx
import { Horizon } from '@stellar/stellar-sdk';

const horizon = new Horizon.Server('https://horizon.example.com', {
  headers: { Authorization: 'Bearer …' },
});

<BalanceCard publicKey="G..." horizonServer={horizon} />;
```

### 5. Amounts and untrusted text

The package also exports the helpers the widgets use:

- `formatStellarAmount`, `compareStellarAmounts`, `stroopsToDisplayXlm` and `parseStellarAmount` format, sort and parse Stellar amounts exactly with `BigInt`, across the whole int64 stroop range.
- `sanitizeImageUrl` allows only `https:` URLs and same-origin `/` paths, and `sanitizeDisplayText` strips BiDi spoofing and control characters from memos and asset codes.

### 6. Content Security Policy

The widgets run under a strict CSP with no `'unsafe-eval'` and no `'unsafe-inline'`. See [docs/SECURITY.md](docs/SECURITY.md) for an example policy and the Horizon and RPC hosts to allow in `connect-src`.

---

### RTL layout support

All component stylesheets use CSS logical properties (`margin-inline-start/end`, `padding-inline`, `text-align: start/end`), so widgets mirror correctly inside `dir="rtl"` containers (Arabic, Hebrew, Persian locales). Stellar StrKeys, hashes, and numeric amounts stay left-to-right via `direction: ltr; unicode-bidi: isolate`, so addresses never scramble:

```tsx
<div dir="rtl" lang="ar">
  <BalanceCard accountId="G..." />
</div>
```

<<<<<<< HEAD
<<<<<<< HEAD
Without a provider, `LoomPortal` renders into `document.body` as before — no breaking change for standard apps. The container also accepts any `HTMLElement`, e.g. a mount point inside an iframe document.

### 4. Code snippets (XDR / JSON / CLI)

`CopyableCodeBlock` renders long base64 XDR blobs, BigInt-formatted JSON, and CLI snippets with a copy button (with `aria-live` confirmation), word-wrap toggle, byte/character count badge, and optional `maxLines` collapsing:

```tsx
import { CopyableCodeBlock } from 'astral-loom-widgets';

<CopyableCodeBlock code={envelopeXdr} language="xdr" title="Envelope XDR" defaultWrap />;
<CopyableCodeBlock code={json} language="json" maxLines={10} />;
```
=======
=======
Without a provider, `LoomPortal` renders into `document.body` as before — no breaking change for standard apps. The container also accepts any `HTMLElement`, e.g. a mount point inside an iframe document.
### 4. Live DEX price ticker

`AssetPriceTicker` shows the last-trade price, 24h change (arrow + sign + color), and 24h base volume for a pair, sourced from Horizon's `/trade_aggregations` endpoint and refreshed on an interval:

```tsx
import { AssetPriceTicker } from 'astral-loom-widgets';

<AssetPriceTicker
  baseAsset={{ code: 'XLM' }}
  counterAsset={{ code: 'USDC', issuer: 'GA5Z...' }}
  network="public"
  refreshIntervalMs={60000}
/>;
```
## 💡 Interactive Demo

The [`examples/demo-app/`](examples/demo-app/) Widget Playground lets you edit theme tokens live, switch light / dark / high-contrast and networks, and load preset Testnet accounts and contracts in one click. Run it locally or visit [astral-loom-widgets.vercel.app](https://astral-loom-widgets.vercel.app).
**New: [Cross-package kit + widgets starter](examples/kit-plus-widgets/)** — a React 19/Vite app connecting Freighter, Albedo, or xBull with `astral-loom-kit`, then passing the wallet address directly into the widgets. It also demonstrates kit Soroban reads, `mapStellarError`, and light/dark themes.

See the [widgets-only demo](examples/demo-app/) or visit [astral-loom-widgets.vercel.app](https://astral-loom-widgets.vercel.app).

---

## 🤝 Community & Maintainers

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md).

- **Telegram**: [Join our Telegram group](https://t.me/+G91vPNmPa-diM2U8)
- **Maintainers**: [@Temmy2026](https://github.com/Temmy2026), [@Olasunkanmi975](https://github.com/Olasunkanmi975)

## 🛠️ Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, component guidelines, and testing instructions.

[![Contributors](https://contrib.rocks/image?repo=astral-loom/astral-loom-widgets&v=2)](https://github.com/astral-loom/astral-loom-widgets/graphs/contributors)
