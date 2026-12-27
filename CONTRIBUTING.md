# Contributing to Astral Loom Widgets

We welcome contributions to `astral-loom-widgets`! Please follow these guidelines to help keep the component library accessible, themeable, and well-tested.

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/astral-loom/astral-loom-widgets.git
   cd astral-loom-widgets
   ```

2. **Install dependencies (Node.js >= 22.12):**
   ```bash
   npm install
   ```

3. **Run all verification checks:**
   ```bash
   npm run lint
   npm run format:check
   npm run typecheck
   npm test
   npm run build
   ```

### React 18 / React 19 compatibility

The package supports `react >= 18`. CI runs the `react-compat` matrix job against both majors. To reproduce locally:

```bash
npm install --no-save react@18 react-dom@18 @types/react@18 @types/react-dom@18
npm run test:react-compat   # typecheck + tests (incl. StrictMode suite) + build
npm ci                      # restore React 19
```

Every widget must be covered by `src/__tests__/strict-mode.test.tsx`.

## Component Guidelines

- **Styling:** Use external CSS files with `--loom-*` CSS custom properties (`src/styles/theme.css`) so components support light/dark themes and consumer customization.
- **Lifecycle Safety:** Always guard asynchronous `useEffect` requests against unmounting and prop changes.
- **Accessibility:** Associate `<label htmlFor>` with inputs, use `role="alert"` for error states, and `role="status"` for loading indicators.
- **Accessibility documentation:** Keep the [WCAG 2.2 AA and widget accessibility guide](docs/ACCESSIBILITY.md) accurate when changing a widget's roles, status messages, keyboard behavior, or theme tokens.
- **Testing:** Mock `@stellar/stellar-sdk` Horizon/RPC calls in unit tests (never make live network calls in tests) and ensure zero React `act(...)` warnings.

## Pull Request Guidelines

1. Create a branch (`git checkout -b feat/my-widget` or `git checkout -b fix/my-bug`).
2. Add or update unit tests in `src/components/__tests__/`.
3. Verify `lint`, `format:check`, `typecheck`, `test`, and `build` all pass locally.
4. Submit a Pull Request referencing any related issue (`Closes #<issue>`).

## Visual regression tests (#139)

The Playwright gallery renders the public widgets exported by `src/index.ts` and a locale-provider example. It checks coverage against the public component exports, uses deterministic Horizon and Soroban RPC responses, and blocks unexpected external requests. Chromium runs desktop (1280px) and mobile (375px) snapshots in light, dark and forced-colors high-contrast modes.

```sh
npm ci
npx playwright install --with-deps chromium
npm run test:visual -- --update-snapshots
npm run test:visual -- --update-snapshots=none
```

Generate the first baselines on Ubuntu 24.04 using the pinned Playwright browser version, inspect the PNGs under `tests/visual/snapshots/`, and commit the reviewed images. The visual CI workflow uploads candidate baselines when none exist, but deliberately fails until approved snapshots are committed. On subsequent runs it compares against committed snapshots without updating them. Inspect actual, expected and diff images in `test-results/`; never update snapshots just to silence a regression. The gallery checks page overflow without hiding it, and the visual suite supplements rather than replaces the standard CI checks.

## End-to-end smoke tests (#147)

From the repository root with Node.js 22.12 or newer:

```sh
npm ci
npm ci --prefix examples/demo-app
npm ci --prefix site
npx playwright install chromium
npm run test:e2e
```

The suite builds the root library, stages its built package in the site's installed dependency (without modifying its manifest or lockfile), then builds both applications and launches their production preview servers on ports 4180 and 4181. The demo already links to the root library. Running `npm ci --prefix site` again restores the published site dependency.

Browser requests to Horizon and Soroban RPC are fulfilled with deterministic local fixtures; the site's Google Fonts stylesheet is mocked with an empty response to use offline fallback fonts. Unexpected external requests, uncaught page exceptions, console errors, HTTP errors and broken images fail the tests. The suite exercises widget rendering, keyboard theme switching, invalid account input and Soroban argument validation. No live Stellar credentials are required. CI uses Ubuntu 24.04. Failure screenshots and traces are saved under `test-results/`.
