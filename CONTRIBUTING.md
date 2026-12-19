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
