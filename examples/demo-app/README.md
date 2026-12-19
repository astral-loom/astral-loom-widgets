# Astral Loom Widgets Demo

A Vite + React app demonstrating the Stellar widgets, including a Soroban Sandbox for trying verified Stellar Testnet Native XLM Stellar Asset Contract (SAC) methods.

The sandbox presets `symbol`, `decimals`, `name`, and `balance` on the Native XLM SAC. Preset buttons populate a valid contract ID, method, and arguments in `<SorobanContractUI />`; the contract ID and invocation fields remain editable. A custom contract ID can be pasted into the sandbox field.

The XLM SAC Testnet contract ID is `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`. The presets were verified against the public Stellar Testnet Soroban RPC. Simulation is read-only: it does not submit a transaction, charge gas, or require a wallet popup.

### Typed argument examples

The Arguments field accepts comma-separated JSON values. Typed prefixes should be JSON strings:

```text
"address:GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST", "i128:1000", "symbol:transfer"
```

Each example argument above is shown for syntax only; a contract method must accept the argument types supplied.

Live demo: https://astral-loom-widgets.vercel.app

## How to run locally

Build the linked widgets package from the repository root first:

```bash
npm install
npm run build
```

Then from this directory:

```bash
npm install
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173) in your browser.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```
