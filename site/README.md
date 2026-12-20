# Astral Loom Landing Site

Static Vite + React landing page for the [Astral Loom](https://github.com/astral-loom) Stellar & Soroban developer ecosystem, deployed at [astral-loom-site.vercel.app](https://astral-loom-site.vercel.app).

## Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

The landing page includes live Stellar Testnet widget previews. The preview
queries Horizon for the selected public key; the install tabs also provide
copyable quick starts for the Kit, CLI, and Widgets packages.
