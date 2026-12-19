# Accessibility and WCAG 2.2 AA

This document describes the accessibility semantics currently present in Astral Loom Widgets and gives integrators a VPAT-style review checklist. It is an implementation guide, **not an Accessibility Conformance Report (ACR), VPAT, or certification**. The components have not been independently audited against WCAG 2.2 AA. Conformance depends on the consuming application, theme, content, browser, and assistive technology as well as this library.

## Widget semantics and interaction

No widget defines custom keyboard shortcuts or key handlers. Interactive controls use native HTML buttons, inputs, and forms; expected keyboard behavior is the browser's standard behavior. Static content and the QR code do not add keyboard stops.

| Widget                | Roles and structure                                                                                                                                                                                                              | Live regions and errors                                                                                                                                                                                                                         | Keyboard interaction                                                                                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BalanceCard`         | A `h3` heading, list of balances, and text values. The network badge is ordinary text. The public-key copy control is a native button.                                                                                           | Loading uses `role="status"` and `aria-busy="true"` via `Skeleton`. Fetch/validation errors use `role="alert"`. The empty-balances message is ordinary text. `CopyButton` announces a successful copy in a polite, atomic status region.        | Tab to the copy button; activate with Enter or Space. No other widget-specific key bindings.                                                                                                        |
| `TransactionHistory`  | A `h3` followed by a native table with header cells and data rows. “Load More” is a native button.                                                                                                                               | Initial loading uses `role="status"` and `aria-busy="true"`. Fetch errors use `role="alert"`. The loading-more label changes and disables the button, but newly loaded rows and completion are not announced through a live region.             | Use normal browser table/browse navigation. Tab to “Load More”; activate with Enter or Space. While loading more, the button is disabled.                                                           |
| `QRPaymentRequest`    | The generated SVG has a title identifying the destination; the destination, amount, and memo are also rendered as text. It has no interactive controls.                                                                          | Invalid destination, issuer, amount, or memo is rendered by `EmptyState` with `role="alert"`.                                                                                                                                                   | No widget keyboard controls or tab stops. The QR image is an alternative payment method, not a substitute for the displayed payment details.                                                        |
| `AssetBadge`          | Asset code and issuer are text. The built-in Stellar SVG has `role="img"` and the accessible name “Stellar XLM”; a supplied icon image has the asset code as its `alt`. The letter fallback is hidden from assistive technology. | No live regions or error states.                                                                                                                                                                                                                | No widget keyboard controls or tab stops. Do not rely on the issuer's hover title as the only way to expose important information.                                                                  |
| `SorobanContractUI`   | A native form with an `h3`, explicitly associated labels and text inputs, and a native submit button.                                                                                                                            | Invalid contract IDs and simulation errors use `role="alert"`. The submit label changes to “Simulating…” and the button is disabled while working. The result is a `<pre>` but is not a live region; completion is not announced automatically. | Tab through the labeled inputs and submit button. Enter submits the form where the browser's native form behavior permits. Buttons activate with Enter or Space. No custom shortcuts.               |
| `AccountSignerEditor` | A native form with headings, explicitly associated labels, number/text inputs, and native Add, Remove, and Save buttons. Invalid inputs have `aria-invalid`. Signer lists use native list markup.                                | Lockout warnings, inline validation messages, add errors, and submission errors use `role="alert"`. Total weight is ordinary text and is not announced as a live update.                                                                        | Tab in DOM order through fields and buttons; use native input editing and number-control behavior. Buttons activate with Enter or Space; Enter submits the form where native form behavior permits. |

### Shared primitives

- `Skeleton` uses `role="status"` and `aria-busy="true"`.
- `EmptyState` has no role by default; `variant="error"` defaults to `role="alert"`. A supplied `role` overrides that default.
- `CopyButton` is a native button and announces successful copying through `role="status"`, `aria-live="polite"`, and `aria-atomic="true"`. Clipboard failure is not announced.
- `StatusBadge` and `TruncatedKey` are ordinary text elements, not status or image roles. `TruncatedKey` puts the full value in a native `title`; ensure essential identifiers are otherwise available to users.

## VPAT-style WCAG 2.2 AA checklist

The status below is **Not formally evaluated** for every widget. The evidence column records what is present in the implementation and calls out behavior that still needs validation or remediation; it does not imply that a success criterion passes.

| Widget                | Relevant criteria to evaluate                                                        | Implementation evidence and known validation points                                                                                                                                                                                                                    | Status                 |
| --------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `BalanceCard`         | 1.1.1, 1.3.1, 1.4.3, 1.4.11, 2.1.1, 2.4.7, 2.4.11, 2.5.8, 4.1.2, 4.1.3               | Text/list structure, button name, loading status, and error alert are present. Check text and focus contrast in both themes, copy-button focus visibility and target size, and whether fetch-state changes are announced as expected.                                  | Not formally evaluated |
| `TransactionHistory`  | 1.3.1, 1.4.3, 1.4.11, 2.1.1, 2.4.7, 2.4.11, 2.5.8, 4.1.3                             | Native table headers, a native pagination button, loading status, and error alert are present. Check focus visibility, narrow-screen table access, header associations, and announcement of incremental loading (not currently a live region).                         | Not formally evaluated |
| `QRPaymentRequest`    | 1.1.1, 1.3.1, 1.4.3, 1.4.11, 3.3.1, 4.1.3                                            | SVG title, visible payment details, and validation alerts are present. Confirm the QR title is exposed by target browser/screen-reader combinations and that each visual error is understandable without color.                                                        | Not formally evaluated |
| `AssetBadge`          | 1.1.1, 1.3.1, 1.4.3, 1.4.11, 4.1.2                                                   | SVG and supplied-image alternatives plus asset text are present. Check icon/text contrast and ensure the issuer is not available only through hover.                                                                                                                   | Not formally evaluated |
| `SorobanContractUI`   | 1.3.1, 1.4.3, 1.4.11, 2.1.1, 2.4.7, 2.4.11, 2.5.8, 3.3.1, 3.3.2, 4.1.2, 4.1.3        | Form labels and error alerts are present. Inputs do not currently set `aria-invalid` or associate their error messages; the result and completion are not live announcements. Check focus appearance/visibility and error recovery.                                    | Not formally evaluated |
| `AccountSignerEditor` | 1.3.1, 1.4.3, 1.4.11, 2.1.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8, 3.3.1, 3.3.2, 4.1.2, 4.1.3 | Labels, `aria-invalid`, alerts, and native controls are present. Check that errors are associated with their inputs (they are not currently linked with `aria-describedby`), focus and target-size requirements, and announcements of changed total weight/submission. | Not formally evaluated |

For each applicable criterion, assess the widget in its default, loading, empty, error, disabled, and populated states as relevant. Also verify the final application’s page-level landmarks, heading hierarchy, accessible names, zoom/reflow, and focus order; a widget-level checklist cannot establish page conformance.

## Keyboard and screen-reader test matrix

There are no library-defined keyboard shortcuts. Test keyboard operation without a mouse:

1. Use Tab and Shift+Tab to reach every enabled button and input in a predictable order; confirm disabled controls are skipped and focus is visible.
2. Activate Copy, Add Signer, Remove, Save, and Load More with Enter and Space. Submit the Soroban and signer forms using their native submit behavior.
3. Check native table navigation and headings in `TransactionHistory`; verify the page remains operable when its table scrolls horizontally.
4. Trigger invalid form values, network failures, loading states, and successful results. Confirm alerts and status messages are announced once and meaningfully; note the missing Soroban result/loading live announcement and transaction load-more completion announcement.
5. Test at least NVDA with Firefox or Chrome and VoiceOver with Safari. For mobile deployments, include TalkBack with Chrome. Verify the actual rendered app and its theme; do not infer screen-reader conformance from the DOM or automated scan alone.

## Theme contrast and custom `--loom-*` tokens

The stylesheet defines light tokens in [`src/styles/theme.css`](../src/styles/theme.css) and dark overrides for `[data-loom-theme='dark']`. Apply `data-loom-theme="dark"` to a parent of the widgets to use the dark token set. Custom properties inherit, so scope overrides to the widget container or an application theme root.

For each theme and every state, choose token values that meet at least:

- **4.5:1** contrast for normal-size text against its actual background; **3:1** for large text (WCAG 1.4.3).
- **3:1** contrast for visual information needed to identify controls, states, and focus indicators against adjacent colors (WCAG 1.4.11).
- Do not communicate success, error, receive/send direction, or focus using color alone. Preserve text labels, shapes, and visible focus indicators.

Check the actual token pairs, not just `--loom-text` against `--loom-bg`. In particular, check `--loom-text-muted` against both `--loom-bg` and `--loom-surface`; `--loom-accent` and `--loom-accent-hover` against their backgrounds; white button text against the accent; `--loom-success` against `--loom-success-bg`; `--loom-danger` against `--loom-danger-bg`; and `--loom-border` against adjacent surfaces where it outlines an input or other required UI component. Include hover, focus, disabled, error, and forced-colors states. A disabled control may be exempt from some contrast requirements, but do not use that exemption for content needed to understand the page.

The default colors are starting values, not a conformance guarantee. For example, the dark `--loom-accent` (`#6366f1`) with white button text measures about **4.47:1**, below 4.5:1 for normal-size text; the dark accent on `--loom-surface` (`#1e293b`) is about **3.27:1**, which is insufficient for normal-size text. The default borders are also deliberately subtle and do not reach 3:1 against their surfaces. Recheck after overriding tokens, and adjust colors where the actual text/control pair fails.

| Token                                  | Use                                                           | Integrator check                                                                             |
| -------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `--loom-bg`                            | Main widget background                                        | Check `--loom-text`, muted text, error/success text, and controls on this color.             |
| `--loom-surface`                       | Secondary surfaces and controls                               | Check all text/badge pairs and required input boundaries on this color.                      |
| `--loom-border`                        | Separators and control borders                                | Meet 3:1 against adjacent colors when the border is needed to identify a control or state.   |
| `--loom-text`                          | Primary text                                                  | Meet 4.5:1 on every surface used.                                                            |
| `--loom-text-muted`                    | Supporting text and labels                                    | Meet 4.5:1 on every surface used; “muted” is not an exception.                               |
| `--loom-accent`, `--loom-accent-hover` | Interactive accents, focus rings, badges, and primary buttons | Check text on accent and accent against adjacent colors separately.                          |
| `--loom-success`, `--loom-success-bg`  | Success and receive states                                    | Check success text on its background and retain a text label.                                |
| `--loom-danger`, `--loom-danger-bg`    | Errors and danger controls                                    | Check danger text on its background and retain an error message/icon or other non-color cue. |
| `--loom-radius`, `--loom-font`         | Shape and typography                                          | These do not replace contrast, legibility, zoom, or target-size testing.                     |

## High contrast, reduced motion, and RTL

- **High contrast / forced colors:** The library does not currently provide a dedicated `forced-colors` stylesheet. Test in Windows High Contrast/forced-colors mode. Ensure control boundaries, focus, and status differences remain visible; prefer system colors where needed and avoid opting out with `forced-color-adjust: none` unless the result is verified.
- **Reduced motion:** There is no animated shimmer in the current skeleton, but the shared copy button has a short color transition and the library does not currently define a `prefers-reduced-motion` override. If your application adds motion, honor the preference; you can also disable the library transition in your theme:

  ```css
  @media (prefers-reduced-motion: reduce) {
    .loom-primitive-copy-btn {
      transition: none;
    }
  }
  ```

- **Right-to-left:** Components inherit text direction from their parent, so set `dir="rtl"` on the appropriate application/widget container and test mixed-direction Stellar keys, addresses, amounts, and memos. There is no dedicated RTL stylesheet, and some alignment rules (for example, transaction table cells) use physical `left` alignment; override those with logical properties such as `text-align: start` where appropriate.

## Run automated axe-core checks

The library's `npm test` command runs Vitest in `happy-dom`; it does **not** run axe-core. Add an axe scan to a browser-level test harness in the consuming app or demo. Browser scans complement, but do not replace, keyboard and screen-reader testing.

For the repository demo, install the test-only packages from its directory:

```bash
cd examples/demo-app
npm install --save-dev @playwright/test @axe-core/playwright
npx playwright install chromium
```

In a separate terminal, start the demo from the repository root:

```bash
npm --prefix examples/demo-app run dev -- --host 127.0.0.1
```

Add a Playwright test at `examples/demo-app/tests/accessibility.spec.ts` and scan a page/state that renders the widgets:

```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('demo has no automated WCAG 2.2 A/AA violations', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  expect(results.violations).toEqual([]);
});
```

From `examples/demo-app`, run the test with `npx playwright test tests/accessibility.spec.ts`. Configure the app's test command/web server as appropriate for your harness. Scan representative light and dark themes and each meaningful state; if the demo does not render a state, build a fixture for it. Review axe results rather than suppressing them blindly: automated tools cannot verify contrast in every rendered combination, keyboard behavior, announcement quality, or WCAG conformance as a whole.

## Related documentation

- [Project README](../README.md)
- [Contributing and verification commands](../CONTRIBUTING.md)
