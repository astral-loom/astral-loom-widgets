import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { NetworkName } from '../network';
import { formatStellarAmount, stroopsToDisplayXlm } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { resolveHorizonUrl } from '../utils/stellarNetworks';
import './PaymentReceiptCard.css';

export type ReceiptStatus = 'success' | 'failed' | 'pending';

interface ReceiptFields {
  /** The 64-character transaction hash */
  hash: string;
  status: ReceiptStatus;
  network: NetworkName;
  from: string;
  to: string;
  /** Decimal amount, for example `10.5000000` */
  amount: string;
  assetCode: string;
  assetIssuer?: string;
  memo?: string;
  /** Fee charged, in stroops */
  feeStroops?: number | string;
  ledger?: number;
  /** An ISO date string, a Date, or epoch milliseconds */
  timestamp?: string | number | Date;
}

interface ReceiptCommonProps {
  /** Optional extra CSS class */
  className?: string;
}

/** Controlled mode: the caller already has the receipt data. */
export interface PaymentReceiptControlledProps extends ReceiptCommonProps, ReceiptFields {
  txHash?: undefined;
  horizonUrl?: undefined;
}

/** Lookup mode: fetch the transaction from Horizon by hash. */
export interface PaymentReceiptLookupProps extends ReceiptCommonProps {
  txHash: string;
  network: NetworkName;
  horizonUrl?: string;
  hash?: undefined;
}

/** Props for {@link PaymentReceiptCard}: pass the receipt fields (controlled), or `txHash` and `network` (Horizon lookup). */
export interface PaymentReceiptCardProps {
  /** The 64-character transaction hash */
  hash?: string | undefined;
  status?: ReceiptStatus | undefined;
  from?: string | undefined;
  to?: string | undefined;
  /** Decimal amount, for example `10.5000000` */
  amount?: string | undefined;
  assetCode?: string | undefined;
  assetIssuer?: string | undefined;
  memo?: string | undefined;
  /** Fee charged, in stroops */
  feeStroops?: number | string | undefined;
  ledger?: number | undefined;
  /** An ISO date string, a Date, or epoch milliseconds */
  timestamp?: string | number | Date | undefined;
  /** Look the transaction up on Horizon by its 64-character hash. */
  txHash?: string | undefined;
  /** Network of the receipt or of the lookup. */
  network?: NetworkName | undefined;
  /** Horizon base URL override for lookup mode. */
  horizonUrl?: string | undefined;
  /** Optional extra CSS class */
  className?: string | undefined;
}

interface ReceiptView {
  hash: string;
  status: ReceiptStatus;
  network: string;
  from?: string | undefined;
  to?: string | undefined;
  amount?: string | undefined;
  assetCode?: string | undefined;
  assetIssuer?: string | undefined;
  memo?: string | undefined;
  feeStroops?: number | string | undefined;
  ledger?: number | undefined;
  timestamp?: string | number | Date | undefined;
}

type LookupState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; receipt: ReceiptView }
  | { status: 'error'; message: string };

interface HorizonTransaction {
  hash: string;
  successful?: boolean;
  ledger?: number;
  created_at?: string;
  fee_charged?: string;
  memo?: string;
  memo_type?: string;
}

interface HorizonOperation {
  type: string;
  from?: string;
  to?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_account?: string;
  funder?: string;
  account?: string;
  starting_balance?: string;
}

interface OperationsResponse {
  _embedded?: { records?: HorizonOperation[] };
}

const TX_HASH_PATTERN = /^[0-9a-fA-F]{64}$/;
const HTTP_URL_PATTERN = /^https?:\/\//i;
const COPY_RESET_MS = 2000;
const TRANSFER_TYPES = new Set([
  'payment',
  'path_payment_strict_send',
  'path_payment_strict_receive',
]);
const STATUS_LABELS: Record<ReceiptStatus, string> = {
  success: 'Confirmed',
  failed: 'Failed',
  pending: 'Pending',
};

function extractTransfer(body: OperationsResponse): Partial<ReceiptView> {
  for (const operation of body._embedded?.records ?? []) {
    if (TRANSFER_TYPES.has(operation.type)) {
      const native = operation.asset_type === 'native';
      return {
        from: operation.from ?? operation.source_account,
        to: operation.to,
        amount: operation.amount,
        assetCode: native ? 'XLM' : operation.asset_code,
        assetIssuer: native ? undefined : operation.asset_issuer,
      };
    }
    if (operation.type === 'create_account') {
      return {
        from: operation.funder,
        to: operation.account,
        amount: operation.starting_balance,
        assetCode: 'XLM',
      };
    }
  }
  return {};
}

async function fetchReceipt(
  hash: string,
  base: string,
  network: string,
  signal: AbortSignal,
): Promise<LookupState> {
  try {
    const response = await fetch(`${base}/transactions/${hash.toLowerCase()}`, { signal });
    if (response.status === 404) {
      return {
        status: 'error',
        message:
          'Transaction not found on this network. It may still be pending, ' +
          'or the hash may belong to another network.',
      };
    }
    if (!response.ok) {
      return { status: 'error', message: `Horizon returned an error (HTTP ${response.status}).` };
    }
    const tx = (await response.json()) as HorizonTransaction;

    let transfer: Partial<ReceiptView> = {};
    try {
      const operationsUrl = `${base}/transactions/${hash.toLowerCase()}/operations?limit=200`;
      const operations = await fetch(operationsUrl, { signal });
      if (operations.ok) {
        transfer = extractTransfer((await operations.json()) as OperationsResponse);
      }
    } catch {
      // The transfer summary is optional; the receipt still shows what the transaction holds.
    }

    const hasMemo = tx.memo !== undefined && tx.memo_type !== undefined && tx.memo_type !== 'none';
    return {
      status: 'ready',
      receipt: {
        hash: tx.hash,
        status: tx.successful === false ? 'failed' : 'success',
        network,
        memo: hasMemo ? tx.memo : undefined,
        feeStroops: tx.fee_charged,
        ledger: tx.ledger,
        timestamp: tx.created_at,
        ...transfer,
      },
    };
  } catch {
    return {
      status: 'error',
      message: 'Could not reach Horizon. Check your connection and try again.',
    };
  }
}

function explorerUrl(network: string, hash: string): string | null {
  if (network === 'mainnet') return `https://stellar.expert/explorer/public/tx/${hash}`;
  if (network === 'testnet') return `https://stellar.expert/explorer/testnet/tx/${hash}`;
  return null;
}

function formatTimestamp(value: string | number | Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? sanitizeDisplayText(value, 40) : undefined;
  }
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function formatFee(fee: number | string | undefined): string | undefined {
  if (fee === undefined) return undefined;
  try {
    return `${stroopsToDisplayXlm(fee)} XLM`;
  } catch {
    return undefined;
  }
}

function formatTransfer(view: ReceiptView): string | undefined {
  if (view.amount === undefined) return undefined;
  const formatted = formatStellarAmount(view.amount, { fallback: view.amount });
  const amount = sanitizeDisplayText(formatted, 40);
  const code = view.assetCode ? sanitizeDisplayText(view.assetCode, 12) : '';
  return `${amount} ${code}`.trim();
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="loom-receipt-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * A printable confirmation receipt for a Stellar payment. Pass the receipt fields directly,
 * or pass `txHash` and `network` to look the transaction up on Horizon.
 */
export function PaymentReceiptCard(props: PaymentReceiptCardProps): React.ReactElement {
  const { className = '' } = props;
  const headingId = useId();
  const lookupHash = props.txHash;
  const networkName = String(props.network);
  const base = resolveHorizonUrl(networkName, props.horizonUrl);
  const hashValid = lookupHash !== undefined && TX_HASH_PATTERN.test(lookupHash);
  const baseValid = HTTP_URL_PATTERN.test(base);

  const [lookup, setLookup] = useState<LookupState>({ status: 'idle' });
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (lookupHash === undefined || !hashValid || !baseValid) return undefined;
    const controller = new AbortController();
    setLookup({ status: 'loading' });
    void fetchReceipt(lookupHash, base, networkName, controller.signal).then((next) => {
      if (!controller.signal.aborted) setLookup(next);
    });
    return () => controller.abort();
  }, [lookupHash, hashValid, baseValid, base, networkName]);

  const copyHash = useCallback(async (hash: string) => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    try {
      await navigator.clipboard.writeText(hash);
    } catch {
      if (!mountedRef.current) return;
      setCopied(false);
      setCopyFailed(true);
      return;
    }
    if (!mountedRef.current) return;
    setCopyFailed(false);
    setCopied(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined;
      setCopied(false);
    }, COPY_RESET_MS);
  }, []);

  const rootClass = `loom-receipt ${className}`.trim();
  const errorCard = (message: string): React.ReactElement => (
    <div className={`${rootClass} loom-receipt--error`} role="alert">
      <p className="loom-receipt-error-message">{message}</p>
    </div>
  );

  let view: ReceiptView;
  if (props.txHash === undefined) {
    const controlled = props as unknown as PaymentReceiptControlledProps;
    view = {
      hash: controlled.hash,
      status: controlled.status,
      network: networkName,
      from: controlled.from,
      to: controlled.to,
      amount: controlled.amount,
      assetCode: controlled.assetCode,
      assetIssuer: controlled.assetIssuer,
      memo: controlled.memo,
      feeStroops: controlled.feeStroops,
      ledger: controlled.ledger,
      timestamp: props.timestamp,
    };
  } else {
    if (!hashValid) return errorCard('Enter a valid 64-character hexadecimal transaction hash.');
    if (!baseValid) return errorCard('The Horizon URL must start with http:// or https://.');
    if (lookup.status === 'error') return errorCard(lookup.message);
    if (lookup.status !== 'ready') {
      return (
        <div className={rootClass} role="status" aria-busy="true">
          <p className="loom-receipt-loading">Loading receipt...</p>
        </div>
      );
    }
    view = lookup.receipt;
  }

  const transfer = formatTransfer(view);
  const timestamp = formatTimestamp(view.timestamp);
  const fee = formatFee(view.feeStroops);
  const link = explorerUrl(view.network, view.hash);

  return (
    <article className={rootClass} aria-labelledby={headingId}>
      <header className="loom-receipt-header">
        <h3 className="loom-receipt-title" id={headingId}>
          Payment receipt
        </h3>
        <span className={`loom-receipt-status loom-receipt-status--${view.status}`}>
          {STATUS_LABELS[view.status]}
        </span>
      </header>
      <dl className="loom-receipt-details">
        {transfer ? <Row label="Amount">{transfer}</Row> : null}
        {view.from ? (
          <Row label="From">
            <code className="loom-receipt-value">{view.from}</code>
          </Row>
        ) : null}
        {view.to ? (
          <Row label="To">
            <code className="loom-receipt-value">{view.to}</code>
          </Row>
        ) : null}
        {view.assetIssuer ? (
          <Row label="Asset issuer">
            <code className="loom-receipt-value">{view.assetIssuer}</code>
          </Row>
        ) : null}
        {view.memo ? <Row label="Memo">{sanitizeDisplayText(view.memo, 64)}</Row> : null}
        {fee ? <Row label="Network fee">{fee}</Row> : null}
        {timestamp ? <Row label="Date">{timestamp}</Row> : null}
        {view.ledger !== undefined ? <Row label="Ledger">{String(view.ledger)}</Row> : null}
        <Row label="Network">{capitalize(view.network)}</Row>
        <Row label="Transaction hash">
          <code className="loom-receipt-value">{view.hash}</code>
        </Row>
      </dl>
      <div className="loom-receipt-actions">
        <button
          type="button"
          className="loom-receipt-button"
          onClick={() => void copyHash(view.hash)}
        >
          {copied ? 'Copied' : 'Copy hash'}
        </button>
        {link ? (
          <a className="loom-receipt-link" href={link} target="_blank" rel="noopener noreferrer">
            View on Stellar Expert
          </a>
        ) : null}
        <button
          type="button"
          className="loom-receipt-button loom-receipt-button--ghost"
          onClick={() => window.print()}
        >
          Print receipt
        </button>
      </div>
      <span className="loom-receipt-sr" role="status" aria-live="polite">
        {copied ? 'Transaction hash copied to clipboard.' : ''}
        {copyFailed ? 'Could not copy. Select the hash and copy it manually.' : ''}
      </span>
    </article>
  );
}
