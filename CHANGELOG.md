# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Theme helpers `buildLoomThemeCss`, `loomThemeStyle`, `sanitizeLoomThemeOverrides`, `isLoomThemeToken`, `LOOM_THEME_TOKENS` and `LOOM_THEME_DEFAULTS` for generating `--loom-*` overrides (unknown tokens and values that could break out of a declaration are dropped).
- `examples/demo-app` is now an interactive Widget Playground: collapsible Theme Customizer with live `--loom-accent` / `--loom-bg` / `--loom-surface` / `--loom-radius` editing, light / dark / high-contrast modes, Copy CSS, a network switcher, one-click Testnet account and contract presets, and every widget including `<AccountSignerEditor />` (closes #144).

### Changed
- `examples/demo-app` splits the Stellar SDK and React into separate chunks, so its production build no longer emits Vite's chunk-size warning.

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
