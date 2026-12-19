# Astral Loom Kit + Widgets Starter

A React 19 + Vite starter showing how `astral-loom-kit` wallet adapters and Soroban helpers fit together with `astral-loom-widgets`.

The app demonstrates:

- Connecting with Freighter, Albedo, or xBull through the kit's `WalletAdapter` implementations.
- Passing the connected public key directly to `BalanceCard`, `TransactionHistory`, and `QRPaymentRequest`; `SorobanContractUI` is ready to simulate contract calls.
- Making a read-only Soroban call with the kit's `readContract` and `jsToScVal` helpers.
- Mapping wallet and RPC failures with `mapStellarError` into an accessible error banner.
- Switching between light and dark themes using `data-loom-theme="dark"` and the widgets' `--loom-*` CSS tokens.

## Run locally

From this directory:

```bash
npm install
npm run dev
```

The widgets package is linked from this repository with `file:../..`; run `npm run build` in the repository root first if its `dist/` output is missing. The starter uses Stellar Testnet and displays a public demo account until you connect a wallet. The Soroban read form submits only when you activate it.

Freighter and xBull require their browser extensions. Albedo opens its browser-based approval flow. The relevant wallet client packages are included as optional wallet adapter peers.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

Tests run in Vitest with `happy-dom` and Testing Library. They cover keyboard theme switching, mapped wallet errors, and forwarding a connected wallet address into the widgets.
