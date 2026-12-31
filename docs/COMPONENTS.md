# Component API Reference

Every widget in `astral-loom-widgets` is a named export from the package root:

```tsx
import {
  BalanceCard,
  TransactionHistory,
  QRPaymentRequest,
import {
  BalanceCard,
  TransactionHistory,
  QRPaymentRequest,
  AssetBadge,
  SorobanContractUI,
  SacTokenCard,
  AccountAvatar,
  ContractMethodSelector,
  StellarErrorAlert,
  StellarPassphraseBadge,
} from 'astral-loom-widgets';
import 'astral-loom-widgets/styles.css';
```

All widgets are client components. Data fetching happens inside `useEffect`, so
they render safely with `react-dom/server` (`renderToString`) and hydrate without
mismatches. They never throw on missing or invalid props: each one renders an
accessible error state instead.

Shared conventions:

- `className?: string` is accepted by every widget and appended to the root
  element's own classes, so composition with utility frameworks works.
- `network?: 'mainnet' | 'testnet' | 'futurenet'` defaults to `'testnet'` and is
  resolved through `NETWORK_PRESETS` from `src/network.ts`.
- Most interactions (copy, pagination, simulation) are handled internally and
  surfaced through `role="status"` / `role="alert"` regions. Widgets with
  selection callbacks document them in their props below.
- Every widget is keyboard operable and screen-reader labelled; colours come
  from `--loom-*` tokens so light and dark themes both work. See
  [THEMING.md](./THEMING.md).

## `<ContractMethodSelector />`

Search and browse Soroban contract methods by name, argument, return type, or
documentation. Methods are grouped into read and write actions. Arrow keys move
the active option, and Enter selects it.

### Props

| Prop             | Type                           | Default  | Description                                                                                 |
| ---------------- | ------------------------------ | -------- | ------------------------------------------------------------------------------------------- |
| `methods`        | `ContractMethod[]`             | required | Methods to display. Each method includes a `name`, `inputs`, `outputs`, and optional `doc`. |
| `selectedMethod` | `string`                       | none     | Name of the currently selected method.                                                      |
| `onSelect`       | `(methodName: string) => void` | required | Called when the active method is selected.                                                  |
| `className`      | `string`                       | `''`     | Optional class appended to the selector root.                                               |

The exported `ContractMethod` type describes each entry in `methods`.

---

## `<EmbedGenerator />`

Interactive widget embed & code generator workspace supporting live prop configuration, light/dark theme switching, direct preview, iframe sandbox preview, and copyable React (JSX/TSX) or HTML `<iframe>` embed snippets.

### Props

| Prop            | Type                                                                                                 | Default                  | Description                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------- |
| `initialWidget` | `'BalanceCard' \| 'TransactionHistory' \| 'QRPaymentRequest' \| 'AssetBadge' \| 'SorobanContractUI'` | `'BalanceCard'`          | Initial widget selected in the workspace.                         |
| `initialTheme`  | `'light' \| 'dark'`                                                                                  | `'dark'`                 | Initial theme for preview and generated code.                     |
| `embedBaseUrl`  | `string`                                                                                             | `window.location.origin` | Base URL used for generated iframe `src` and live iframe sandbox. |
| `className`     | `string`                                                                                             | `''`                     | Optional extra CSS class appended to the root element.            |

---

## `<AccountAvatar />`

Renders a deterministic geometric SVG identicon for a Stellar account, Soroban
contract, or muxed account address. The graphic is generated locally and makes
no network requests.

```tsx
<AccountAvatar address={publicKey} size={48} shape="rounded" />
```

### Props

| Prop            | Type                                | Default    | Required | Description                                                                            |
| --------------- | ----------------------------------- | ---------- | -------- | -------------------------------------------------------------------------------------- |
| `address`       | `string`                            | none       | yes      | A valid Stellar account (`G...`), contract (`C...`), or muxed account (`M...`) StrKey. |
| `size`          | `number`                            | `40`       | no       | Width and height in pixels.                                                            |
| `shape`         | `'circle' \| 'rounded' \| 'square'` | `'circle'` | no       | Outer SVG silhouette.                                                                  |
| `showTypeBadge` | `boolean`                           | `true`     | no       | Show a `G`, `C`, or `M` address-type badge.                                            |
| `className`     | `string`                            | `''`       | no       | Extra class names on the SVG element.                                                  |

### Behavior

- The same valid address always produces the same mirrored pattern on the
  server and client. Accounts, contracts, and muxed accounts use distinct
  geometric marks as well as a type badge by default.
- Invalid keys render an accessible question-mark fallback labelled
  `Invalid Stellar address`.
- Background, border, fallback, and badge colors use `--loom-*` theme tokens.
  The SVG is self-contained and does not request external images.

---

## `<AddressInput />`

Validates Stellar account (`G…`), Soroban contract (`C…`), and muxed account
(`M…`) StrKeys as the user types, with an address-avatar preview. Federation
addresses can be resolved through a caller-provided SEP-0002 resolver.

```tsx
<AddressInput
  value={destination}
  onChange={setDestination}
  resolveFederation={resolveFederation}
  onResolved={({ accountId, memo, memoType }) => {
    if (memo) setPaymentMemo({ memo, memoType });
  }}
/>
```

### Props

| Prop                | Type                                                                                 | Default             | Description                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `value`             | `string`                                                                             | `''`                | Current address value. When omitted, the field manages its own value.                                                                  |
| `onChange`          | `(value: string) => void`                                                            | none                | Called with the trimmed value after edits.                                                                                             |
| `allowedTypes`      | `('account' \| 'contract' \| 'muxed')[]`                                             | all three types     | StrKey address kinds accepted by the field.                                                                                            |
| `resolveFederation` | `(addr: string) => Promise<{ accountId: string; memo?: string; memoType?: string }>` | none                | Resolves a `name*domain.com` federation address; lookups are debounced by 300 ms. The returned account ID must be a valid `G…` StrKey. |
| `onResolved`        | `(result: { accountId: string; memo?: string; memoType?: string }) => void`          | none                | Called only after a current federation lookup succeeds.                                                                                |
| `label`             | `string`                                                                             | `'Stellar address'` | Visible label associated with the input.                                                                                               |
| `disabled`          | `boolean`                                                                            | `false`             | Disables editing and prevents federation lookups.                                                                                      |

### Behavior

- Validates with the SDK's `StrKey.isValidEd25519PublicKey`,
  `StrKey.isValidContract`, and `StrKey.isValidMed25519PublicKey` methods.
- Leading and trailing whitespace is removed on input. Invalid checksums and
  disallowed address types produce linked inline feedback through
  `aria-invalid` and `aria-describedby`.
- A federation resolver result that arrives after the value changes or the
  field unmounts is ignored. Lookup failures are shown as accessible errors.
- The address preview and controls use `--loom-*` theme tokens.

---

## `<BalanceCard />`

Live account balances from Horizon, with `StrKey` validation and
copy-to-clipboard on the truncated public key.

```tsx
<BalanceCard publicKey={publicKey} network="testnet" />
```

### Props

| Prop               | Type                                    | Default                               | Required | Description                                                                        |
| ------------------ | --------------------------------------- | ------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `publicKey`        | `string`                                | none                                  | yes      | Stellar account (`G…`, 56 chars). Validated with `StrKey.isValidEd25519PublicKey`. |
| `network`          | `'mainnet' \| 'testnet' \| 'futurenet'` | `'testnet'`                           | no       | Selects the Horizon endpoint from `NETWORK_PRESETS`.                               |
| `horizonUrl`       | `string`                                | `NETWORK_PRESETS[network].horizonUrl` | no       | Overrides the Horizon endpoint (local standalone nodes, private Horizon).          |
| `className`        | `string`                                | `''`                                  | no       | Extra class names on the root `.loom-balance-card`.                                |
| `retryOnReconnect` | `boolean`                               | `false`                               | no       | Refetch once when the browser comes back online after a failed request.            |

### Behavior

- Renders native (`XLM`), issued asset (`asset_code` + truncated issuer) and
  liquidity pool (`LP Shares`) rows, each keyed deterministically.
- The **Copy** button writes the full public key to the clipboard and shows
  `Copied!` for 1.8s. Clipboard access is guarded, so it is a no-op in SSR and
  in runtimes without `navigator.clipboard`.
- While the request is in flight the card renders a `role="status"` region with
  `aria-busy="true"`.

### Error states

| Situation              | Rendered output                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| No `publicKey`         | `role="alert"`: `No Stellar public key provided.`                                                                       |
| Malformed key          | `role="alert"`: `Invalid Stellar public key.`                                                                           |
| Horizon request failed | `role="alert"` with the Horizon error message.                                                                          |
| Empty account          | Neutral `No balances found.` status row.                                                                                |
| Browser offline        | `<OfflineNotice />` (`role="status"`) above the content; it uses `--loom-*` tokens so it follows light and dark themes. |

---

## `<TransactionHistory />`

Recent payment and account-creation operations for an account, with
cursor-based pagination.

```tsx
<TransactionHistory publicKey={publicKey} network="testnet" limit={10} />
```

### Props

| Prop               | Type                                    | Default                               | Required | Description                                                                                                                                                             |
| ------------------ | --------------------------------------- | ------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publicKey`        | `string`                                | none                                  | yes      | Stellar account (`G…`, 56 chars). Validated with `StrKey`.                                                                                                              |
| `network`          | `'mainnet' \| 'testnet' \| 'futurenet'` | `'testnet'`                           | no       | Selects the Horizon endpoint.                                                                                                                                           |
| `horizonUrl`       | `string`                                | `NETWORK_PRESETS[network].horizonUrl` | no       | Overrides the Horizon endpoint.                                                                                                                                         |
| `limit`            | `number`                                | `10`                                  | no       | Operations fetched per page; also drives the **Load More** cursor.                                                                                                      |
| `className`        | `string`                                | `''`                                  | no       | Extra class names on the root `.loom-tx-history`.                                                                                                                       |
| `expandableRows`   | `boolean`                               | `false`                               | no       | When true, adds a keyboard-accessible expand toggle per row showing transaction hash, counterparty, source account, asset issuer, paging token, memo, and copy actions. |
| `enableExport`     | `boolean`                               | `false`                               | no       | When true, renders client-side **Export CSV** and **Export JSON** buttons for the currently loaded transactions.                                                        |
| `exportFilename`   | `string`                                | `stellar-transactions-<prefix>`       | no       | Optional base filename for CSV/JSON exports (extension is appended automatically and sanitized).                                                                        |
| `retryOnReconnect` | `boolean`                               | `false`                               | no       | Refetch once when the browser comes back online after a failed request.                                                                                                 |

### Behavior

- Maps `payment`, `path_payment_strict_receive`, `path_payment_strict_send` and
  `create_account` operations into `Receive`, `Send`, `Account Created` and
  `Account Funded` rows with `+` / `-` amounts and directional colouring.
- Dates are rendered with `toLocaleDateString` inside the effect, never during
  the first render, so server and client markup match.
- **Load More** follows Horizon's cursor and appends pages; it is only shown
  when a next page exists and the page was full.

### Error states

| Situation                   | Rendered output                                                        |
| --------------------------- | ---------------------------------------------------------------------- |
| No `publicKey`              | `.loom-empty` block: `No public key provided`.                         |
| Malformed key               | `role="alert"`: `Error: Invalid Stellar public key.`                   |
| Fetch or pagination failure | `role="alert"` with the error message.                                 |
| No operations               | `No recent transactions found.`                                        |
| First page loading          | `role="status"` + `aria-busy="true"`: `Loading transaction history...` |

---

## `<QRPaymentRequest />`

Renders a SEP-0007 `web+stellar:pay` payment request as a scannable QR code.

```tsx
<QRPaymentRequest
  destination={publicKey}
  amount="12.5"
  assetCode="USDC"
  assetIssuer={issuer}
  memo="Invoice 42"
  size={200}
/>
```

### Props

| Prop                 | Type                                                       | Default       | Required              | Description                                                                                                      |
| -------------------- | ---------------------------------------------------------- | ------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `destination`        | `string`                                                   | none          | yes                   | Receiving account (`G…`). Invalid keys render an error instead of a QR.                                          |
| `amount`             | `string`                                                   | `undefined`   | no                    | Positive decimal, max 7 decimal places. Omitted from the URI when absent.                                        |
| `assetCode`          | `string`                                                   | `'XLM'`       | no                    | Asset code; blank values fall back to `XLM`.                                                                     |
| `assetIssuer`        | `string`                                                   | `undefined`   | for non-native assets | Required (and `StrKey` validated) whenever `assetCode` is not native `XLM`.                                      |
| `memo`               | `string`                                                   | `undefined`   | no                    | Optional memo value; validated according to `memoType` (default `MEMO_TEXT`, max 28 UTF-8 bytes).                |
| `memoType`           | `'MEMO_TEXT' \| 'MEMO_ID' \| 'MEMO_HASH' \| 'MEMO_RETURN'` | `'MEMO_TEXT'` | no                    | SEP-0007 memo type encoded as `memo_type` when `memo` is provided.                                               |
| `msg`                | `string`                                                   | `undefined`   | no                    | Optional human-readable payer message (max 300 characters per SEP-0007).                                         |
| `originDomain`       | `string`                                                   | `undefined`   | no                    | Optional SEP-0007 `origin_domain` (valid domain name, e.g. `pay.example.com`).                                   |
| `network`            | `'mainnet' \| 'testnet' \| 'futurenet'`                    | `undefined`   | no                    | Automatically attaches `network_passphrase` for non-mainnet networks per SEP-0007.                               |
| `networkPassphrase`  | `string`                                                   | `undefined`   | no                    | Explicit `network_passphrase` override in the SEP-0007 URI.                                                      |
| `size`               | `number`                                                   | `200`         | no                    | QR edge length in pixels.                                                                                        |
| `className`          | `string`                                                   | `''`          | no                    | Extra class names on the root `.loom-qr-request`.                                                                |
| `showCopyUri`        | `boolean`                                                  | `false`       | no                    | When true, renders a **Copy URI** button with live-region feedback.                                              |
| `showDownload`       | `boolean`                                                  | `false`       | no                    | When true, renders QR code download button(s) in the configured `downloadFormat`.                                |
| `downloadFormat`     | `'svg' \| 'png' \| 'both'`                                 | `'svg'`       | no                    | Graphic format(s) offered when `showDownload` is enabled.                                                        |
| `showOpenWalletLink` | `boolean`                                                  | `false`       | no                    | When true, renders an **Open in Wallet** `<a href={uri}>` link.                                                  |
| `logoUrl`            | `string`                                                   | `undefined`   | no                    | Optional HTTPS or same-origin logo URL embedded in the center of the QR code (upgrades error correction to `H`). |

### Behavior

- The generated URI is mirrored on the root element as
  `data-sep0007-uri`, which makes it easy to assert in tests or to hand to a
  "copy link" button.
- The QR is rendered by `qrcode.react` at error-correction level `M` with a
  quiet-zone margin and an accessible `title`.

### Error states

| Situation                                      | Rendered output                           |
| ---------------------------------------------- | ----------------------------------------- |
| Invalid `destination`                          | `role="alert"`: `Invalid Stellar address` |
| Non-native asset without a valid `assetIssuer` | `role="alert"`: `Invalid asset issuer`    |
| Non-positive or > 7 decimal `amount`           | `role="alert"`: `Invalid amount`          |
| `memo` over 28 UTF-8 bytes                     | `role="alert"`: `Invalid memo`            |

---

## `<AssetBadge />`

Compact asset label for native XLM or an issued asset.

```tsx
<AssetBadge assetCode="USDC" issuer={issuer} size="md" />
```

### Props

| Prop        | Type                   | Default     | Required | Description                                                                          |
| ----------- | ---------------------- | ----------- | -------- | ------------------------------------------------------------------------------------ |
| `assetCode` | `string`               | none        | yes      | Displayed asset code (`XLM`, `USDC`, …).                                             |
| `issuer`    | `string`               | `undefined` | no       | Issuer public key, truncated to `GABC...WXYZ`. Omit for native XLM.                  |
| `iconUrl`   | `string`               | `undefined` | no       | Optional asset icon; falls back to the inline SVG / letter tile if it fails to load. |
| `size`      | `'sm' \| 'md' \| 'lg'` | `'md'`      | no       | Badge density.                                                                       |
| `className` | `string`               | `''`        | no       | Extra class names on the root `.loom-asset-badge`.                                   |

### Behavior

- Native XLM is detected from the asset code and always uses the inline SVG
  Stellar mark, which cannot be spoofed by a remote icon.
- The inline SVG is exposed as `role="img"` with the label `Stellar XLM`.

### Error states

AssetBadge cannot fail: an unreachable `iconUrl` degrades to the letter tile and
no prop validation error is rendered.

---

## `<SorobanContractUI />`

Form that simulates a Soroban contract invocation against Soroban RPC and shows
the decoded return value.

```tsx
<SorobanContractUI contractId={contractId} network="testnet" />
```

### Props

| Prop            | Type                                           | Default                           | Required | Description                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | ---------------------------------------------- | --------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contractId`    | `string`                                       | none                              | yes      | Soroban contract (`C…`, 56 chars). Validated with `StrKey.isValidContract`.                                                                                                                                                                                                                                                                                                                                                       |
| `network`       | `'mainnet' \| 'testnet' \| 'futurenet'`        | `'testnet'`                       | no       | Supplies the RPC endpoint and the network passphrase used to build the simulation transaction.                                                                                                                                                                                                                                                                                                                                    |
| `rpcUrl`        | `string`                                       | `NETWORK_PRESETS[network].rpcUrl` | no       | Overrides the Soroban RPC endpoint.                                                                                                                                                                                                                                                                                                                                                                                               |
| `headingLevel`  | `number`                                       | `3`                               | no       | Heading level for the contract title.                                                                                                                                                                                                                                                                                                                                                                                             |
| `initialMethod` | `string`                                       | `''`                              | no       | Prefills the method name input.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `initialArgs`   | `string`                                       | `''`                              | no       | Prefills the arguments input.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `sorobanServer` | `rpc.Server`                                   | none                              | no       | Injected Soroban RPC client.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `walletAdapter` | `SorobanWalletAdapter`                         | none                              | no       | Optional wallet with `getPublicKey`, `connect`, and `signTransaction`. When supplied, a Simulate (read) / Execute (write) radio toggle is rendered; execute mode fetches the account with `getAccount`, simulates, assembles with `rpc.assembleTransaction`, signs via the adapter, submits with `sendTransaction`, and polls `getTransaction` until the receipt lands. Without it the widget stays in read-only simulation mode. |
| `onTxConfirmed` | `(receipt: SorobanTxConfirmedReceipt) => void` | none                              | no       | Called once with `{ hash, ledger, status, returnValue? }` after an executed invocation confirms on-chain. Not called for simulation-only runs or failed receipts.                                                                                                                                                                                                                                                                 |
| `initialMode`   | `'simulate' \| 'execute'`                      | `'simulate'`                      | no       | Initial toggle position when a `walletAdapter` is supplied.                                                                                                                                                                                                                                                                                                                                                                       |
| `className`     | `string`                                       | `''`                              | no       | Extra class names on the root `.soroban-contract-ui`.                                                                                                                                                                                                                                                                                                                                                                             |

### Behavior

- Arguments accept plain JSON values or typed prefixes: `address:`,
  `symbol:`, `string:`, `bool:`, `u32:`, `i32:`, `u64:`, `i64:`, `u128:`,
  `i128:` and `void:`. Unprefixed values go through `nativeToScVal`.
- Builds the transaction with `SIMULATION_SOURCE_ACCOUNT`, fee `100` and a
  30-second timeout, then calls `server.simulateTransaction`.
- Decodes the return value with `scValToNative` and prints it with a BigInt-safe
  serialiser.
- Both inputs are labelled with `useId()` ids, so the same markup renders on the
  server and on the client.
- In execute mode the transaction is built from the wallet account returned by
  `server.getAccount(publicKey)`, simulated, assembled with
  `rpc.assembleTransaction`, signed with `walletAdapter.signTransaction(tx, network)`,
  and submitted with `server.sendTransaction`. The widget then polls
  `server.getTransaction(hash)` until the receipt is `SUCCESS` or `FAILED`,
  showing the hash, ledger, and decoded return value. Unmounting or switching
  contract/network aborts in-flight work and stops polling.

### Error states

| Situation                  | Rendered output                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Invalid `contractId`       | `role="alert"` block: `Invalid Soroban Contract ID`                                                         |
| Unparsable arguments       | Error box: `Arguments must be valid JSON values separated by commas`                                        |
| Simulation error           | Error box with the RPC error string                                                                         |
| Expired contract state     | Error box naming the minimum restore fee in stroops                                                         |
| Successful call            | `<pre class="result-box">` with `Simulation Success:` and the decoded value                                 |
| Wallet connection failure  | Error box: `Wallet connection failed`                                                                       |
| Wallet signing rejection   | Error box: `Wallet rejected or failed to sign the transaction`                                              |
| Network rejects submission | Error box: `Transaction was rejected by the network`                                                        |
| On-chain `FAILED` receipt  | Error box: `Transaction failed on-chain`; `onTxConfirmed` is not called                                     |
| Confirmation timeout       | Error box: `Timed out waiting for transaction confirmation`                                                 |
| Confirmed execution        | Result box with `Transaction confirmed`, hash, ledger, and decoded return value; `onTxConfirmed` fires once |

---

## `<SacTokenCard />`

Displays Stellar Asset Contract metadata and, when requested, an account's
balance and spender allowance using Soroban RPC read simulations.

```tsx
<SacTokenCard
  assetCode="USDC"
  assetIssuer={issuer}
  accountAddress={account}
  spenderAddress={spender}
  network="testnet"
/>
```

### Props

| Prop             | Type                                    | Default                           | Required                           | Description                                                                                       |
| ---------------- | --------------------------------------- | --------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `contractId`     | `string`                                | none                              | one of `contractId` or `assetCode` | Existing SAC contract address, validated with `StrKey.isValidContract`.                           |
| `assetCode`      | `string`                                | none                              | one of `contractId` or `assetCode` | Classic Stellar asset code. Use `XLM` without an issuer for the native asset.                     |
| `assetIssuer`    | `string`                                | none                              | no                                 | Issuer for a classic credit asset; required unless the asset is native XLM.                       |
| `accountAddress` | `string`                                | none                              | no                                 | Stellar public key. When set, simulates `balance(address)`.                                       |
| `spenderAddress` | `string`                                | none                              | no                                 | Stellar public key. With `accountAddress`, simulates `allowance(accountAddress, spenderAddress)`. |
| `network`        | `'mainnet' \| 'testnet' \| 'futurenet'` | `'testnet'`                       | no                                 | Selects the SAC ID derivation passphrase and RPC endpoint.                                        |
| `rpcUrl`         | `string`                                | `NETWORK_PRESETS[network].rpcUrl` | no                                 | Overrides the Soroban RPC endpoint.                                                               |
| `className`      | `string`                                | `''`                              | no                                 | Extra class names on the root `.loom-sac-token-card`.                                             |

### Behavior

- Classic assets derive their deterministic SAC address through
  `Asset.contractId()` for the selected network.
- Reads `name()`, `symbol()`, `decimals()`, and the optional balance and
  allowance methods with Soroban `rpc.Server` simulations.
- Formats `i128` amounts with integer-only `BigInt` decimal scaling and the
  on-chain decimals value.
- Simulations are cancelled on unmount or when relevant props change. Status
  and error messages use live/alert regions for assistive technology.
- Uses the shared `--loom-*` color tokens and works inside light and dark
  `data-loom-theme` containers.

### Error states

| Situation                                                          | Rendered output                            |
| ------------------------------------------------------------------ | ------------------------------------------ |
| Missing asset identity or conflicting contract/classic asset props | `role="alert"` with an input explanation.  |
| Invalid contract or account address                                | `role="alert"` with a validation message.  |
| RPC or simulation failure                                          | `role="alert"` with the simulation error.  |
| Read in progress                                                   | `role="status"`: `Loading token details…`. |

---

## `<SignerProgressTracker />`

Displays cryptographically verified signatures for a Stellar transaction and
tracks their cumulative signer weight against the required threshold.

```tsx
<SignerProgressTracker
  xdr={transactionXdr}
  network="testnet"
  signers={[
    { key: alicePublicKey, weight: 2, label: 'Alice' },
    { key: bobPublicKey, weight: 1, label: 'Bob' },
  ]}
  requiredWeight={3}
  onSign={async () => signTransaction()}
  onSubmit={async (signedXdr) => submitTransaction(signedXdr)}
/>
```

### Props

| Prop             | Type                                                | Default | Required | Description                                                          |
| ---------------- | --------------------------------------------------- | ------- | -------- | -------------------------------------------------------------------- |
| `xdr`            | `string`                                            | none    | yes      | Base64 transaction envelope, possibly partially signed.              |
| `network`        | `NetworkName`                                       | none    | yes      | Selects the network passphrase used to hash the transaction.         |
| `signers`        | `{ key: string; weight: number; label?: string }[]` | none    | yes      | Signers to track. Duplicate keys count once.                         |
| `requiredWeight` | `number`                                            | none    | yes      | Cumulative weight needed before Submit is enabled.                   |
| `onSign`         | `() => Promise<void>`                               | none    | no       | Renders a Co-sign button. The parent passes the updated `xdr` back.  |
| `onSubmit`       | `(xdr: string) => Promise<void>`                    | none    | no       | Called with the XDR when the threshold is met and Submit is pressed. |
| `className`      | `string`                                            | `''`    | no       | Extra class names on the root `.loom-signer-progress`.               |

### Behavior

- Each `DecoratedSignature` is verified with Ed25519 against the transaction hash
  for each listed signer. A matching 4-byte hint without a valid signature does
  not count.
- Submit is enabled only when `collectedWeight >= requiredWeight`, `onSubmit` is
  provided and no action is in flight.
- Undecodable XDR renders a `role="alert"` message; `onSign`/`onSubmit` failures
  render the thrown message in a `role="alert"` as well.
- Styling uses `--loom-*` tokens, so `data-loom-theme="dark"` works unchanged.

---

## `<AccountSignerEditor />`

Form that edits an account's multisig signers and master/low/medium/high
thresholds and hands back the minimal diff to submit.

```tsx
<AccountSignerEditor
  currentSigners={signers}
  currentThresholds={{ masterWeight: 1, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }}
  onSubmit={(plan) => submitSetOptionsTx(plan)}
/>
```

### Props

| Prop                | Type                                                                                | Default | Required | Description                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `currentSigners`    | `AccountSigner[]` (`{ key, weight }`)                                               | none    | yes      | Signers currently on the account, excluding the master key. Seeded into the editable draft.                                                                 |
| `currentThresholds` | `AccountThresholds` (`{ masterWeight, lowThreshold, medThreshold, highThreshold }`) | none    | yes      | Current weights used both to seed the draft and to compute the diff.                                                                                        |
| `onSubmit`          | `(plan: SignerUpdatePlan) => Promise<void> \| void`                                 | none    | yes      | Receives `{ added, updated, removed, thresholds, thresholdsChanged }` on submit. A returned promise puts the form in its submitting state until it settles. |
| `disabled`          | `boolean`                                                                           | `false` | no       | Disables threshold inputs, signer rows, the add-signer row and the submit button.                                                                           |
| `className`         | `string`                                                                            | `''`    | no       | Extra class names on the root `.loom-signer-editor`.                                                                                                        |

### Behavior

- Thresholds are integers in `0..255`; signer weights are integers in `1..255`.
  Out-of-range or non-numeric input is rejected before submit, never silently
  coerced.
- New signer keys are validated with `StrKey.isValidEd25519PublicKey`, so a typo
  cannot be added to the draft.
- `computeSignerUpdatePlan(currentSigners, nextSigners, currentThresholds,
nextThresholds)` is exported alongside the component and returns only what
  changed: `added`, `updated` (weight changed), `removed` (key gone), the next
  `thresholds` and a `thresholdsChanged` flag. Submitting an unchanged form
  therefore produces an empty plan.
- The header shows the live `Total Weight` (master weight plus every signer
  weight); the sum is recomputed on each edit.
- All inputs are labelled with `useId()` ids, so the markup is stable across
  server and client renders.

### Error states

| Situation                                        | Rendered output                                                                                                                  |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Threshold not an integer in `0..255`             | `role="alert"` under the field: `Must be an integer 0-255.`                                                                      |
| Signer weight not an integer in `1..255`         | `role="alert"` under the field: `Signer weight must be an integer 1-255.` (after an edit to that row)                            |
| New signer key is not a valid Ed25519 public key | `role="alert"` under the add row: `Signer key must be a valid 56-character G-prefixed Stellar public key.`                       |
| Total weight below the high threshold            | `Account Lockout Risk:` banner (`data-testid="lockout-alert"`) listing every reason and advising more weight or lower thresholds |
| No additional signers                            | `No additional signers configured.` in place of the signer list                                                                  |

---

## `<StellarErrorAlert />`

Turns any raw Stellar, Soroban, Horizon, or wallet error into friendly copy.
The component never throws and never assumes the input is an `Error` instance.
On the root element it exposes `data-loom-error-category` and `data-loom-error-code`.

```tsx
<StellarErrorAlert error={error} onRetry={refetch} onDismiss={clearError} />
```

### Props

| Prop                   | Type         | Default | Required | Description                                                             |
| ---------------------- | ------------ | ------- | -------- | ----------------------------------------------------------------------- |
| `error`                | `unknown`    | none    | yes      | Raw error thrown by the Stellar SDK, Horizon, Soroban RPC, or a wallet. |
| `onRetry`              | `() => void` | none    | no       | Shows a Retry button when provided.                                     |
| `onDismiss`            | `() => void` | none    | no       | Shows a Dismiss button when provided.                                   |
| `showTechnicalDetails` | `boolean`    | `false` | no       | Renders the technical details disclosure expanded on first paint.       |
| `className`            | `string`     | `''`    | no       | Extra class names on the root `.loom-error-alert`.                      |

The exported helpers `explainStellarError(error)` and `safeStringify(value)` can be
reused outside of the alert for toasts, logs, and tests.

---

## `<StellarPassphraseBadge />`

Shows the configured network, its truncated network ID (SHA-256 of the network
passphrase), and a details popover with the passphrase, network ID, Horizon URL,
and Soroban RPC URL. Each value has a copy button.

```tsx
<StellarPassphraseBadge network="testnet" />
```

### Props

| Prop                 | Type          | Default            | Required | Description                                                     |
| -------------------- | ------------- | ------------------ | -------- | --------------------------------------------------------------- |
| `network`            | `NetworkName` | none               | yes      | Built-in network preset the widget is configured for.           |
| `customPassphrase`   | `string`      | preset passphrase  | no       | Overrides the network passphrase for local or private networks. |
| `horizonUrl`         | `string`      | preset Horizon URL | no       | Overrides the Horizon endpoint.                                 |
| `rpcUrl`             | `string`      | preset RPC URL     | no       | Overrides the Soroban RPC endpoint.                             |
| `showDetailsPopover` | `boolean`     | `false`            | no       | Opens the details popover on first paint.                       |
| `className`          | `string`      | `''`               | no       | Extra class names on the root `.loom-passphrase-badge`.         |

When an override is active, the badge shows a `custom` flag and the popover
includes a warning that the passphrase must match the endpoints.

---

## `<OfflineNotice />`

Small `role="status"` indicator for lost connectivity. `<BalanceCard />` and
`<TransactionHistory />` render it automatically while `useOnlineStatus()`
reports offline, so it needs no wiring; use it directly in your own widgets.

```tsx
const online = useOnlineStatus();
return online ? null : <OfflineNotice />;
```

### Props

| Prop        | Type        | Default                                     | Required | Description                                           |
| ----------- | ----------- | ------------------------------------------- | -------- | ----------------------------------------------------- |
| `message`   | `ReactNode` | `'You are offline. Check your connection.'` | no       | Text shown next to the icon.                          |
| `className` | `string`    | `''`                                        | no       | Extra class names on the root `.loom-offline-notice`. |

### Behavior

- `useOnlineStatus()` follows `navigator.onLine` and the window `online` /
  `offline` events, removes its listeners on unmount, and returns `true` during
  server rendering and hydration.
- With `retryOnReconnect`, a widget that is showing an error refetches once when
  connectivity returns. It never retries while online, so it cannot loop.
- Colours come from `--loom-*` tokens (light, dark and high-contrast).

---

## Testing recipes

```tsx
import { render, screen } from '@testing-library/react';
import { QRPaymentRequest } from 'astral-loom-widgets';

it('encodes a SEP-0007 request', () => {
  const { container } = render(<QRPaymentRequest destination={PUBLIC_KEY} amount="5" />);
  expect(container.firstElementChild?.getAttribute('data-sep0007-uri')).toContain(
    'web+stellar:pay?destination=',
  );
  expect(screen.getByText('5 XLM')).toBeTruthy();
});
```

Render widgets inside `<div data-loom-theme="dark">` to snapshot the dark theme,
and see [THEMING.md](./THEMING.md) for the full token catalog.

## `<AssetSelector />`

Searchable Stellar asset combobox with keyboard navigation, verified badges,
balances and custom `code:issuer` entry.

```tsx
<AssetSelector assets={assets} value={asset} onChange={setAsset} allowCustomAsset />
```

### Props

| Prop               | Type                               | Default            | Required | Description                                                                                     |
| ------------------ | ---------------------------------- | ------------------ | -------- | ----------------------------------------------------------------------------------------------- |
| `assets`           | `SelectableAsset[]`                | none               | yes      | Assets shown in the list. Each has `code`, optional `issuer`, `name`, `balance` and `verified`. |
| `value`            | `SelectableAsset`                  | `undefined`        | no       | Selected asset; its code pre-fills the input.                                                   |
| `onChange`         | `(asset: SelectableAsset) => void` | none               | yes      | Called when the user selects or adds an asset.                                                  |
| `allowCustomAsset` | `boolean`                          | `false`            | no       | Shows the custom asset form with issuer validation.                                             |
| `placeholder`      | `string`                           | `'Search assets…'` | no       | Input placeholder text.                                                                         |
| `label`            | `string`                           | `'Select asset'`   | no       | Accessible label for the input.                                                                 |
| `disabled`         | `boolean`                          | `false`            | no       | Disables the input and custom asset submit button.                                              |
| `className`        | `string`                           | `''`               | no       | Extra class names on the root element.                                                          |

### Behavior

- Filters assets by code, name and issuer as the user types.
- Supports ArrowUp, ArrowDown, Enter and Escape keyboard navigation.
- Custom assets require a 1–12 character alphanumeric code and a valid Stellar issuer key.

---

## `<SessionTimeoutNotice />`

Accessible banner or modal shown when the wallet session expires, is
reconnected or is disconnected.

```tsx
<SessionTimeoutNotice reason="expired" onReconnect={reconnect} />
```

### Props

| Prop                | Type                                                | Default     | Required | Description                                                      |
| ------------------- | --------------------------------------------------- | ----------- | -------- | ---------------------------------------------------------------- |
| `reason`            | `'expired' \| 'account-switched' \| 'disconnected'` | none        | yes      | Session state that triggered the notice.                         |
| `previousPublicKey` | `string`                                            | `undefined` | no       | Previous account key; shown when the account switched.           |
| `currentPublicKey`  | `string`                                            | `undefined` | no       | Current account key; shown when the account switched.            |
| `onReconnect`       | `() => void \| Promise<void>`                       | none        | yes      | Called when the user clicks **Reconnect wallet**.                |
| `onDismiss`         | `() => void`                                        | `undefined` | no       | Adds a **Dismiss** button and enables Escape to close the modal. |
| `variant`           | `'banner' \| 'modal'`                               | `'banner'`  | no       | Inline banner or modal dialog presentation.                      |
| `className`         | `string`                                            | `''`        | no       | Extra class names on the notice element.                         |

### Behavior

- Uses `role="alert"` for banners and `role="alertdialog"` with focus trapping for modals.
- Truncates account keys and shows reconnect errors in a `role="alert"` message.

---

## `<ClaimableBalancesList />`

Lists Horizon claimable balances for an account with predicate status badges and
a claim action.

```tsx
<ClaimableBalancesList publicKey={publicKey} onClaim={claim} />
```

### Props

| Prop         | Type                                               | Default                               | Required | Description                                                |
| ------------ | -------------------------------------------------- | ------------------------------------- | -------- | ---------------------------------------------------------- |
| `publicKey`  | `string`                                           | none                                  | yes      | Stellar account (`G…`, 56 chars). Validated with `StrKey`. |
| `network`    | `'mainnet' \| 'testnet' \| 'futurenet'`            | `'testnet'`                           | no       | Selects the Horizon endpoint from `NETWORK_PRESETS`.       |
| `horizonUrl` | `string`                                           | `NETWORK_PRESETS[network].horizonUrl` | no       | Overrides the Horizon endpoint.                            |
| `onClaim`    | `(balance: ClaimableBalanceItem) => Promise<void>` | `undefined`                           | no       | Shows the **Claim** button and handles the claim action.   |
| `className`  | `string`                                           | `''`                                  | no       | Extra class names on the root element.                     |

### Behavior

- Evaluates `abs_before`, `rel_before`, `and`, `or` and `not` claim predicates.
- Shows **Claimable**, **Locked** or **Expired** status for the current time.
- Refreshes predicate status every 30 seconds and warns on invalid keys or Horizon errors.

---

## `<LiquidityPoolCard />`

Displays Horizon AMM liquidity pool reserves, fee tier and the user's
proportional LP share value.

```tsx
<LiquidityPoolCard poolId={poolId} userShares="2.0000000" onDeposit={deposit} />
```

### Props

| Prop         | Type                                    | Default                               | Required | Description                                               |
| ------------ | --------------------------------------- | ------------------------------------- | -------- | --------------------------------------------------------- |
| `poolId`     | `string`                                | none                                  | yes      | 64 hexadecimal character liquidity pool ID.               |
| `network`    | `'mainnet' \| 'testnet' \| 'futurenet'` | `'testnet'`                           | no       | Selects the Horizon endpoint from `NETWORK_PRESETS`.      |
| `horizonUrl` | `string`                                | `NETWORK_PRESETS[network].horizonUrl` | no       | Overrides the Horizon endpoint.                           |
| `userShares` | `string`                                | `'0'`                                 | no       | LP shares held by the user; overrides the account lookup. |
| `publicKey`  | `string`                                | `undefined`                           | no       | Stellar account used to look up the user's LP shares.     |
| `onDeposit`  | `() => void \| Promise<void>`           | `undefined`                           | no       | Shows the **Deposit** button and handles the action.      |
| `onWithdraw` | `() => void \| Promise<void>`           | `undefined`                           | no       | Shows the **Withdraw** button and handles the action.     |
| `className`  | `string`                                | `''`                                  | no       | Extra class names on the root element.                    |

### Behavior

- Computes each reserve's proportional underlying amount with `BigInt` arithmetic.
- Shows the pool fee as a percentage, total shares and user LP shares.
- Rejects malformed pool IDs and invalid public keys with an alert.

---

## `<LoomLocaleProvider />`

Provides locale and translated messages to widgets.

```tsx
<LoomLocaleProvider locale="en-US">
  <BalanceCard publicKey={publicKey} />
</LoomLocaleProvider>
```

### Props

| Prop       | Type                    | Default          | Required | Description                                   |
| ---------- | ----------------------- | ---------------- | -------- | --------------------------------------------- |
| `children` | `React.ReactNode`       | none             | yes      | Widgets that consume the locale context.      |
| `locale`   | `string`                | browser locale   | no       | Locale passed to Intl formatters.             |
| `messages` | `Partial<LoomMessages>` | built-in English | no       | Override any subset of the built-in messages. |

### Behavior

- `useLoomLocale()` reads the nearest provider's messages and formatters.

---

## `<SorobanRestoreBanner />`

Accessible alert banner displaying Soroban state-archival restoration details
and an optional restore action button when `simulateTransaction()` returns a
restore preamble.

```tsx
<SorobanRestoreBanner minResourceFee="2500000" archivedKeysCount={3} onRestore={handleRestore} />
```

### Props

| Prop                | Type                  | Default     | Required | Description                                                |
| ------------------- | --------------------- | ----------- | -------- | ---------------------------------------------------------- |
| `minResourceFee`    | `string`              | none        | yes      | Estimated restoration resource fee in stroops.             |
| `archivedKeysCount` | `number`              | `undefined` | no       | Optional count of archived ledger entries to restore.      |
| `onRestore`         | `() => Promise<void>` | `undefined` | no       | Async callback invoked when the user triggers restoration. |
| `restoring`         | `boolean`             | `false`     | no       | External loading state disabling the restore button.       |
| `error`             | `string \| null`      | `null`      | no       | Optional error message displayed when restoration fails.   |
| `className`         | `string`              | `''`        | no       | Extra class names on the root element.                     |

### Behavior

- Formats `minResourceFee` from stroops to 7-decimal XLM using `BigInt` precision.
- Disables the restore button and sets `aria-busy` while restoration is in progress.

---

## `<SorobanAuthTree />`

Hierarchical WAI-ARIA tree visualizer for Soroban `SorobanAuthorizationEntry`
invocations, credentials, BigInt-safe arguments, and nested `subInvocations`.

```tsx
<SorobanAuthTree entries={authEntries} network="testnet" />
```

### Props

| Prop        | Type                                          | Default     | Required | Description                                                    |
| ----------- | --------------------------------------------- | ----------- | -------- | -------------------------------------------------------------- |
| `entries`   | `(string \| xdr.SorobanAuthorizationEntry)[]` | none        | yes      | Base64 XDR strings or SDK `SorobanAuthorizationEntry` objects. |
| `network`   | `'mainnet' \| 'testnet' \| 'futurenet'`       | `undefined` | no       | Optional Stellar network badge shown in the header.            |
| `className` | `string`                                      | `''`        | no       | Extra class names on the root element.                         |

### Behavior

- Displays `SourceAccount` vs `Address` credentials, signer address, nonce, and signature expiration ledger.
- Supports keyboard tree navigation (`ArrowRight`, `ArrowLeft`, `ArrowDown`, `ArrowUp`, `Enter`, `Space`) and renders an empty state or alert for malformed entries.

---

## `<ScValTreeViewer />`

Collapsible interactive tree inspector for arbitrarily nested Soroban
`xdr.ScVal` values with BigInt 128/256-bit support, UTF-8 byte previews, and
per-node copy buttons.

```tsx
<ScValTreeViewer value={scVal} defaultExpandDepth={2} showTypes maxDepth={12} />
```

### Props

| Prop                 | Type                  | Default | Required | Description                                                    |
| -------------------- | --------------------- | ------- | -------- | -------------------------------------------------------------- |
| `value`              | `xdr.ScVal \| string` | none    | yes      | SDK `xdr.ScVal` instance or base64-encoded `ScVal` XDR string. |
| `defaultExpandDepth` | `number`              | `2`     | no       | Default depth to expand branches automatically.                |
| `showTypes`          | `boolean`             | `true`  | no       | Whether to display type badges next to each node.              |
| `maxDepth`           | `number`              | `12`    | no       | Maximum recursion depth before truncating nested values.       |
| `className`          | `string`              | `''`    | no       | Extra class names on the root element.                         |

### Behavior

- Supports all `ScVal` discriminants, Expand All / Collapse All toolbar actions, and WAI-ARIA keyboard tree navigation.
- Renders an accessible alert for empty or malformed base64 XDR inputs.

---

## `<TransactionSimulatorCard />`

Paste-any-XDR preflight simulator card for Stellar and Soroban transactions
that validates base64 `TransactionEnvelope` XDR locally before invoking
`rpc.Server.simulateTransaction()`.

```tsx
<TransactionSimulatorCard
  network="testnet"
  initialXdr={envelopeXdr}
  onSimulationSuccess={(sim) => console.log(sim)}
/>
```

### Props

| Prop                  | Type                                                        | Default                           | Required | Description                                               |
| --------------------- | ----------------------------------------------------------- | --------------------------------- | -------- | --------------------------------------------------------- |
| `network`             | `'mainnet' \| 'testnet' \| 'futurenet'`                     | none                              | yes      | Target Stellar network preset.                            |
| `rpcUrl`              | `string`                                                    | `NETWORK_PRESETS[network].rpcUrl` | no       | Optional custom Soroban RPC URL.                          |
| `initialXdr`          | `string`                                                    | `''`                              | no       | Optional initial base64 `TransactionEnvelope` XDR string. |
| `onSimulationSuccess` | `(sim: rpc.Api.SimulateTransactionSuccessResponse) => void` | `undefined`                       | no       | Callback fired when simulation succeeds.                  |
| `rpcServer`           | `Pick<rpc.Server, 'simulateTransaction'>`                   | `undefined`                       | no       | Optional injected Soroban RPC server instance.            |
| `className`           | `string`                                                    | `''`                              | no       | Extra class names on the root element.                    |

### Behavior

- Renders distinct accessible panels for validation errors, RPC errors, simulation errors, state-archival restore preambles (`<SorobanRestoreBanner />`), and simulation successes (`<ScValTreeViewer />` + `<SorobanAuthTree />` + diagnostic events).

---

## `<LoomThemeProvider />`

Applies a light, dark, system, or high-contrast theme to every widget below
it, with optional runtime `--loom-*` token overrides and a density hint.

```tsx
<LoomThemeProvider theme="system" density="comfortable" tokens={{ '--loom-accent': '#ff0066' }}>
  <BalanceCard publicKey={publicKey} />
</LoomThemeProvider>
```

### Props

| Prop        | Type                                               | Default         | Required | Description                                                                                              |
| ----------- | -------------------------------------------------- | --------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `children`  | `React.ReactNode`                                  | none            | yes      | Widgets themed by the provider.                                                                          |
| `theme`     | `'light' \| 'dark' \| 'system' \| 'high-contrast'` | `'light'`       | no       | Theme applied via `data-loom-theme`; `system` follows `prefers-color-scheme` live.                       |
| `tokens`    | `Partial<Record<LoomThemeTokenName, string>>`      | none            | no       | Runtime `--loom-*` overrides scoped to the provider wrapper; unknown keys and unsafe values are dropped. |
| `density`   | `'comfortable' \| 'compact'`                       | `'comfortable'` | no       | Exposed as `data-loom-density` for host stylesheets.                                                     |
| `className` | `string`                                           | none            | no       | Extra class names on the provider wrapper.                                                               |

### Behavior

- Sets `data-loom-theme` (resolved) and `data-loom-density` on the wrapper.
- Applies token overrides with `style.setProperty`, so no inline `style`
  attribute is rendered and strict-CSP hosts keep working.
- In `system` mode, listens to `prefers-color-scheme` changes and removes the
  listener on unmount; without `window.matchMedia` it falls back to `light`.
- `useLoomTheme()` reads the requested theme, resolved theme, density, and
  applied tokens from the nearest provider.

`fiatCurrency` `headingLevel` `hideZeroBalances` `horizonServer` `maxHeight` `onRowActivate` `priceProvider` `searchable` `showTrustlineLimits` `sortable` `virtualized`

---

## `<ConfirmTransactionModal />`

Preview a transaction envelope before asking a wallet to sign it. The dialog
decodes the envelope using the selected network, shows the source and fee payer,
maximum fee in XLM and stroops, expiration, and operation details.

### Props

| Prop        | Type                          | Default             | Description                                          |
| ----------- | ----------------------------- | ------------------- | ---------------------------------------------------- |
| `isOpen`    | `boolean`                     | required            | Mounts the review dialog when true.                  |
| `xdr`       | `string`                      | required            | Base64 transaction or fee-bump envelope.             |
| `network`   | `NetworkName`                 | required            | Application-selected network.                        |
| `onConfirm` | `() => Promise<void> \| void` | required            | Invoked after explicit confirmation.                 |
| `onCancel`  | `() => void`                  | required            | Invoked by Cancel or Escape; host closes the dialog. |
| `title`     | `string`                      | Confirm transaction | Accessible dialog heading.                           |
| `className` | `string`                      | empty               | Additional dialog class names.                       |

The Confirm action is disabled for malformed or expired envelopes. Account
merges, master weight zero, infinite timeout and contract invocations require
risk acknowledgement. The dialog traps keyboard focus, restores focus when
closed and prevents duplicate confirmation while an action is pending. It
uses the inherited theme tokens and respects reduced-motion preferences.

This is a preview, not a signature verifier or simulation engine. The network
is selected by the application rather than encoded in the envelope; the host
must sign the exact reviewed XDR on that network and independently validate
authorization, contract effects and fees.

---

## `<WalletConnectButton />`

Connect button for a wallet adapter (Freighter, xBull, Albedo wrappers, etc.).
Restores an already-authorised session on mount and, once connected, shows the
truncated public key with copy and disconnect actions.

```tsx
<WalletConnectButton adapter={adapter} onConnect={(key) => setKey(key)} />
```

### Props

| Prop           | Type                          | Default     | Required | Description                                                            |
| -------------- | ----------------------------- | ----------- | -------- | ---------------------------------------------------------------------- |
| `adapter`      | `WalletAdapter`               | none        | yes      | Object with `connect()`, `getPublicKey()` and optional `disconnect()`. |
| `onConnect`    | `(publicKey: string) => void` | `undefined` | no       | Called after a successful connect or restored session.                 |
| `onDisconnect` | `() => void`                  | `undefined` | no       | Called after the user disconnects.                                     |
| `onError`      | `(error: Error) => void`      | `undefined` | no       | Called with any error thrown by the adapter.                           |
| `className`    | `string`                      | `''`        | no       | Extra class names on the root `.loom-wallet`.                          |

### Error states

Adapter and clipboard failures are shown in an inline error box and passed to
`onError`.

---

## `<AssetVerificationBadge />`

A pill that shows whether an asset issuer is who it claims to be. It only shows **Verified (domain)** when the issuer account's on-chain `home_domain` points at a `stellar.toml` that lists a `[[CURRENCIES]]` entry with the same code and the same issuer. Otherwise it shows **Unverified**, and the native asset shows **Native XLM**.

### Props

| Prop         | Type                                  | Default     | Description                                                        |
| ------------ | ------------------------------------- | ----------- | ------------------------------------------------------------------ |
| `assetCode`  | `string`                              | required    | The asset code. `XLM` with no issuer is the native asset.          |
| `issuer`     | `string`                              | none        | The issuer's public key. Omit for native XLM.                      |
| `network`    | `NetworkName`                         | `'testnet'` | The network whose Horizon is asked for the issuer account.         |
| `horizonUrl` | `string`                              | preset      | Custom Horizon URL. Overrides the network preset.                  |
| `fetchFn`    | `(input, init?) => Promise<Response>` | `fetch`     | Replaces the global `fetch`, for tests, proxies or custom headers. |
| `className`  | `string`                              | none        | Extra CSS class for the pill.                                      |

---

## `<KeypairGeneratorWidget />`

Testnet/Futurenet keypair generator. The secret key is masked until revealed, and Friendbot funding is one click. Mainnet is refused.

| Prop               | Description                                                                           |
| ------------------ | ------------------------------------------------------------------------------------- |
| `network`          | `testnet` (default) or `futurenet`. `mainnet` renders an alert and generates nothing. |
| `onAccountReady`   | Called with the generated keys once the account is funded.                            |
| `showSecretToggle` | Show the reveal toggle for the secret key (default `true`).                           |
| `className`        | Extra CSS class on the root element.                                                  |

---

## `<OrderbookViewer />`

Live SDEX bid/ask table with cumulative depth bars, mid price and spread in basis points. One-sided and empty books are handled, and each price level is a button when `onSelectPrice` is set.

| Prop                | Description                                                              |
| ------------------- | ------------------------------------------------------------------------ |
| `selling`           | Asset being sold: `{ code, issuer? }`. Non-native assets need an issuer. |
| `buying`            | Asset being bought, same shape.                                          |
| `network`           | Network preset used to pick Horizon (default `testnet`).                 |
| `horizonUrl`        | Horizon base URL override.                                               |
| `limit`             | Levels per side to request.                                              |
| `refreshIntervalMs` | Polling interval in milliseconds; timers are cleared on unmount.         |
| `onSelectPrice`     | Called with the price of the level the user picks.                       |
| `className`         | Extra CSS class on the root element.                                     |

---

## `<Sep7UriPreview />`

Security preview for `web+stellar:pay` and `web+stellar:tx` links. It flags unsigned requests and network passphrase mismatches, and shows a `role="alert"` card for a malformed link. The signature is not verified in the browser, and the card says so.

| Prop        | Description                                                 |
| ----------- | ----------------------------------------------------------- |
| `uri`       | The SEP-0007 link to decode.                                |
| `network`   | Network the app is on, compared with the link's passphrase. |
| `onApprove` | Called with the parsed request when the user approves.      |
| `onReject`  | Called when the user rejects the request.                   |
| `className` | Extra CSS class on the root element.                        |

---

## `<PaymentReceiptCard />`

Printable payment receipt with Copy hash, a Stellar Expert link and print styles. Pass the receipt fields directly (controlled), or pass `txHash` and `network` to look the transaction up on Horizon.

| Prop         | Description                                                                        |
| ------------ | ---------------------------------------------------------------------------------- |
| `txHash`     | 64-character transaction hash for lookup mode. It is validated before any request. |
| `network`    | Network of the receipt or the lookup.                                              |
| `horizonUrl` | Horizon base URL override for lookup mode.                                         |
| `className`  | Extra CSS class on the root element.                                               |

In controlled mode the receipt fields (`amount`, `assetCode`, `assetIssuer`, `feeStroops`, `from`, `hash`, `ledger`, `memo`, `status`, `timestamp`, `to`) are passed as props. A 404 or network error in lookup mode renders an error card.

---

## `<QRPaymentScanner />`

SEP-0007 QR code scanner and URI parser widget supporting live camera scanning (via `BarcodeDetector` or a pluggable `decoder`), image upload, and paste-URI fallback.

### Props

| Prop          | Type                                      | Default                            | Description                                                                                 |
| ------------- | ----------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `onScan`      | `(request: ParsedSep0007Request) => void` | required                           | Invoked when a valid SEP-0007 `pay` or `tx` URI is scanned, uploaded, or pasted.            |
| `onError`     | `(message: string) => void`               | `undefined`                        | Invoked when camera access, QR decoding, or SEP-0007 validation fails.                      |
| `decoder`     | `QRDecoder`                               | `undefined`                        | Optional pluggable QR decoder used when `BarcodeDetector` is unavailable or to override it. |
| `autoStart`   | `boolean`                                 | `false`                            | Automatically start the camera when mounted in camera mode.                                 |
| `stopOnScan`  | `boolean`                                 | `true`                             | Stop the camera stream automatically after a valid scan.                                    |
| `defaultMode` | `'camera' \| 'upload' \| 'paste'`         | `'camera'` (or `'paste'` fallback) | Initial input mode.                                                                         |
| `className`   | `string`                                  | `''`                               | Extra CSS class on the root `.loom-qr-scanner` container.                                   |
