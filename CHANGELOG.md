# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Added KeypairGeneratorWidget, OrderbookViewer, Sep7UriPreview and PaymentReceiptCard.

### Added

- `<AssetVerificationBadge />` verifies an asset issuer via its on-chain `home_domain` and `stellar.toml` (closes #78).
- `<ConfirmTransactionModal />` previews transaction XDR, fees, expiration, and operation risks before explicit confirmation (closes #152).
- `<SignerProgressTracker />` shows multi-party signing progress for an XDR envelope: each `DecoratedSignature` is cryptographically verified against the listed signers (a matching 4-byte hint alone is not enough), with a weight progress bar, per-signer checkmarks, Copy XDR, optional Co-sign, and a Submit button gated on `collectedWeight >= requiredWeight`. Malformed XDR is reported via `role="alert"` (closes #59).
- `useOnlineStatus()` hook and `<OfflineNotice />` indicator. `<BalanceCard />` and `<TransactionHistory />` show the notice while the browser is offline and accept `retryOnReconnect` to refetch a failed request once connectivity returns; SSR-safe (closes #168).
- Theme helpers `buildLoomThemeCss`, `loomThemeStyle`, `sanitizeLoomThemeOverrides`, `isLoomThemeToken`, `LOOM_THEME_TOKENS` and `LOOM_THEME_DEFAULTS` for generating `--loom-*` overrides (unknown tokens and values that could break out of a declaration are dropped).
- `examples/demo-app` is now an interactive Widget Playground: collapsible Theme Customizer with live `--loom-accent` / `--loom-bg` / `--loom-surface` / `--loom-radius` editing, light / dark / high-contrast modes, Copy CSS, a network switcher, one-click Testnet account and contract presets, and every widget including `<AccountSignerEditor />` (closes #144).

### Changed

- `examples/demo-app` splits the Stellar SDK and React into separate chunks, so its production build no longer emits Vite's chunk-size warning.
- `React.StrictMode` double-effect test suite for every widget and a React 18 / React 19 CI matrix (`test:react-compat`), closes #141.
- Optional `horizonServer` prop on `<BalanceCard />` and `<TransactionHistory />`, and `sorobanServer` on `<SorobanContractUI />`, so apps can pass a pre-configured or shared SDK client; `horizonUrl` / `rpcUrl` and `NETWORK_PRESETS[network]` still apply when it is omitted (closes #169).
- Exact amount utilities in `src/utils/format.ts` (`formatStellarAmount`, `compareStellarAmounts`, `stroopsToDisplayXlm`, `parseStellarAmount`), built on string and `BigInt` math across the full int64 stroop range (closes #167).
- `sanitizeImageUrl` and `sanitizeDisplayText` in `src/utils/sanitize.ts` (closes #166).
- Static CSP compliance test (`src/__tests__/csp-compliance.test.ts`) over `src/` and `dist/`, and a host-application CSP guide in `docs/SECURITY.md` (closes #165).

### Fixed

- `<AssetBadge />` no longer renders `iconUrl` values outside `https:` and same-origin paths; script, `data:` (including SVG) and `http:` URLs fall back to the letter glyph (closes #166).
- BiDi override and control characters are stripped from displayed memos and asset codes (closes #166).
- `<QRPaymentRequest />` validates amounts with `BigInt` and rejects values above the int64 maximum (`922337203685.4775807`); `<BalanceCard />` and `<TransactionHistory />` format amounts exactly and show `-` for a malformed amount (closes #167).
- `<PaymentForm />` component with `G...`/`M...` destination validation, asset selection from passed-in or Horizon-fetched balances, 7-decimal amount and spendable-balance checks, reserve-aware XLM Max, text/id/hash/return memo validation, and loading plus `role="alert"` error states (closes #65).
- `<FriendbotFaucetButton />` Testnet / Futurenet funding button with `StrKey` validation, `AbortController` cleanup on unmount, friendly parsing of Horizon Friendbot errors (including "already funded"), a configurable cooldown, light/dark theming and accessible status/alert feedback (closes #161).

## [0.2.0] - 2026-12-06

### Added

- `<SorobanContractUI />` component with `StrKey.isValidContract` validation, typed argument prefixes (`address:`, `symbol:`, `u32:`, `i128:`, etc.), `scValToNative` BigInt-safe decoding, and restore detection (with full unit test suite, closes #20).
- Copy-to-Clipboard button on `<BalanceCard />` (closes #3).
- Real cursor-based **Load More** pagination and `Counterparty` column on `<TransactionHistory />`.
- CSS custom property theme system (`src/styles/theme.css`) with built-in dark mode (`data-loom-theme="dark"`) and package `"exports"` exposing `astral-loom-widgets/styles.css`.
- `futurenet` support in `NETWORK_PRESETS`.

### Fixed

- Fixed broken `useEffect` unmount cleanup in `<BalanceCard />` (closes #21) and `<TransactionHistory />`.
- Fixed `<BalanceCard />` infinite loading state when `publicKey` is empty or invalid.
- Fixed `<TransactionHistory />` mislabeling funded `create_account` operations as incoming `+`.
- Fixed **SEP-0007** compliance in `<QRPaymentRequest />`: `memo_type=MEMO_TEXT`, required `assetIssuer` for non-native assets, `URLSearchParams` encoding, and amount / 28-byte memo validation.
- Fixed `<AssetBadge />` native-asset spoofing bug (`!issuer && assetCode === 'XLM'`) and replaced third-party `cryptologos.cc` hotlink with an inline Stellar SVG + `onError` fallback.
- Fixed mainnet Soroban RPC URL (`https://mainnet.sorobanrpc.com`) and replaced Circle's USDC issuer with the canonical zero simulation source account.
- Moved `react`, `react-dom`, and `@stellar/stellar-sdk` to `peerDependencies` (`react >= 18`) to prevent duplicate-React crashes.
- Mocked Horizon in `BalanceCard.test.tsx` (eliminating live network fetches) and eliminated React `act(...)` warnings.

### Removed

- Removed duplicate `site/` copy, default Storybook template files (`src/stories/`), and unconfigured Storybook/Playwright devDependencies.

## [0.1.0] - 2026-08-26

### Added

- Initial release with `<BalanceCard />`, `<TransactionHistory />`, `<QRPaymentRequest />`, and `<AssetBadge />`.
