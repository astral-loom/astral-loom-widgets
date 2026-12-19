# Security guide for host applications

This page is for teams embedding `astral-loom-widgets` in a page that enforces a
Content Security Policy (CSP). To report a vulnerability, see the
[security policy](../SECURITY.md).

## Strict CSP compatibility

The widgets are built to run under a strict policy with no `'unsafe-eval'` and
no `'unsafe-inline'`:

- No component evaluates strings as code (`eval`, `new Function`, string
  callbacks to `setTimeout` or `setInterval`).
- No component injects raw HTML (`dangerouslySetInnerHTML`, `innerHTML`,
  `insertAdjacentHTML`, `document.write`). All text goes through React, which
  escapes it.
- No component renders a `javascript:` or `vbscript:` URL. Asset icon URLs are
  passed through `sanitizeImageUrl`, which allows only `https:` URLs and
  same-origin `/` paths.
- Components set no inline `style` attributes. All styling comes from the
  package stylesheet and the `--loom-*` custom properties in
  `src/styles/theme.css`, so `style-src 'self'` is enough once the stylesheet
  is served from your own origin.
- The QR code is drawn as inline `<svg>` elements, not a `data:` image, so it
  needs no `img-src data:`.

`src/__tests__/csp-compliance.test.ts` scans every source file in `src/` and
the built bundle in `dist/` for these patterns, so a regression fails CI.

## Example policy

Serve `astral-loom-widgets/styles.css` (the `dist/index.css` file) from your
own origin and allow the Stellar endpoints the widgets call:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self';
  img-src 'self' https://assets.example.com;
  connect-src 'self'
    https://horizon.stellar.org
    https://mainnet.sorobanrpc.com;
  object-src 'none';
  base-uri 'self';
  frame-ancestors 'self'
```

### `connect-src`: Horizon and Soroban RPC hosts

`BalanceCard` and `TransactionHistory` call Horizon; `SorobanContractUI` calls
a Soroban RPC server. List the hosts for the networks you use:

| Network | Horizon (`BalanceCard`, `TransactionHistory`) | Soroban RPC (`SorobanContractUI`) |
| --- | --- | --- |
| `mainnet` | `https://horizon.stellar.org` | `https://mainnet.sorobanrpc.com` |
| `testnet` | `https://horizon-testnet.stellar.org` | `https://soroban-testnet.stellar.org` |
| `futurenet` | `https://horizon-futurenet.stellar.org` | `https://rpc-futurenet.stellar.org` |

These are the `NETWORK_PRESETS` in `src/network.ts`. If you pass `horizonUrl`
or `rpcUrl`, or inject your own `horizonServer` or `sorobanServer` client, list
that client's host instead. `QRPaymentRequest` and `AssetBadge` make no network
calls of their own.

### `img-src`: asset icons

`AssetBadge` renders `iconUrl` only when it is an `https:` URL or a `/` path.
List the hosts your icons come from (for example the image hosts named in
issuers' `stellar.toml` files), or use `img-src 'self' https:` if icons can come
from anywhere. `data:` is never needed: `data:` icon URLs are refused and the
badge shows its letter glyph instead.

## Untrusted text

Memos, asset codes and similar on-chain strings are passed through
`sanitizeDisplayText`, which removes BiDi override and isolate characters and
control characters before display. Use it, and `sanitizeImageUrl`, for any
on-chain or `stellar.toml` value your own UI renders next to the widgets. Both
are exported from the package entry point.
