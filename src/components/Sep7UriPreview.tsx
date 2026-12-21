import React, { useId, useMemo } from 'react';
import type { NetworkName } from '../network';
import { stroopsToDisplayXlm } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { parseSep7Uri } from '../utils/sep7';
import type { Sep7PayRequest, Sep7Request, Sep7TxRequest } from '../utils/sep7';
import { NETWORK_PASSPHRASES } from '../utils/stellarNetworks';
import './Sep7UriPreview.css';

export type { Sep7PayRequest, Sep7Request, Sep7TxRequest } from '../utils/sep7';

export interface Sep7UriPreviewProps {
  /** The `web+stellar:pay` or `web+stellar:tx` link to preview */
  uri: string;
  /** The network this app is connected to. Used to flag a passphrase mismatch. */
  network?: NetworkName;
  /** Called with the decoded request when the user approves it */
  onApprove?: (parsed: Sep7Request) => void;
  /** Called when the user rejects (or dismisses) the request */
  onReject?: () => void;
  /** Optional extra CSS class */
  className?: string;
}

function safe(text: string): string {
  return sanitizeDisplayText(text, 300);
}

function describePassphrase(passphrase: string): string {
  const match = Object.entries(NETWORK_PASSPHRASES).find(([, value]) => value === passphrase);
  return match ? match[0] : 'an unknown network';
}

function formatFee(fee: string): string {
  try {
    return `${stroopsToDisplayXlm(fee)} XLM`;
  } catch {
    return safe(fee);
  }
}

function formatUnixSeconds(value: string): string {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return value;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function describeTimeBounds(bounds: Sep7TxRequest['timeBounds']): string {
  if (!bounds) return 'None';
  const { minTime, maxTime } = bounds;
  if (minTime === '0' && maxTime === '0') return 'No time limit';
  const from = minTime === '0' ? 'any time' : formatUnixSeconds(minTime);
  const until = maxTime === '0' ? 'no expiry' : formatUnixSeconds(maxTime);
  return `Valid from ${from} until ${until}`;
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="loom-sep7-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PayDetails({ request }: { request: Sep7PayRequest }): React.ReactElement {
  return (
    <>
      <Detail label="Destination">
        <code className="loom-sep7-value">{request.destination}</code>
      </Detail>
      <Detail label="Amount">{request.amount ?? 'Not set. The sender chooses.'}</Detail>
      <Detail label="Asset">
        {safe(request.assetCode)}
        {request.assetIssuer ? (
          <>
            {' issued by '}
            <code className="loom-sep7-value">{request.assetIssuer}</code>
          </>
        ) : null}
      </Detail>
      {request.memo !== undefined ? (
        <Detail label="Memo">
          {safe(request.memo)} ({request.memoType})
        </Detail>
      ) : null}
    </>
  );
}

function TxDetails({ request }: { request: Sep7TxRequest }): React.ReactElement {
  const count = request.operationCount;
  const types = request.operationTypes.join(', ');
  return (
    <>
      <Detail label={request.feeBump ? 'Fee source' : 'Source account'}>
        <code className="loom-sep7-value">{request.source}</code>
      </Detail>
      <Detail label="Operations">{`${count} operation${count === 1 ? '' : 's'}: ${types}`}</Detail>
      <Detail label="Fee">{formatFee(request.fee)}</Detail>
      <Detail label="Time bounds">{describeTimeBounds(request.timeBounds)}</Detail>
      {request.feeBump ? (
        <Detail label="Fee bump">Yes, this wraps another transaction</Detail>
      ) : null}
    </>
  );
}

/**
 * Security preview for a SEP-0007 link. Decodes every parameter and flags unsigned requests
 * and network mismatches before the user approves anything.
 */
export function Sep7UriPreview({
  uri,
  network,
  onApprove,
  onReject,
  className = '',
}: Sep7UriPreviewProps): React.ReactElement {
  const titleId = useId();
  const result = useMemo(() => parseSep7Uri(uri), [uri]);

  if (!result.ok) {
    return (
      <div className={`loom-sep7 loom-sep7--error ${className}`.trim()} role="alert">
        <h3 className="loom-sep7-title">Cannot preview this link</h3>
        <p className="loom-sep7-error-message">{result.error}</p>
        {onReject ? (
          <div className="loom-sep7-actions">
            <button
              type="button"
              className="loom-sep7-button loom-sep7-button--ghost"
              onClick={onReject}
            >
              Dismiss
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const request = result.request;
  const expected = network ? NETWORK_PASSPHRASES[String(network)] : undefined;
  const mismatch = expected !== undefined && request.networkPassphrase !== expected;

  return (
    <article className={`loom-sep7 ${className}`.trim()} aria-labelledby={titleId}>
      <h3 className="loom-sep7-title" id={titleId}>
        {request.operation === 'pay' ? 'Review payment request' : 'Review transaction request'}
      </h3>
      {request.signed ? (
        <p className="loom-sep7-banner loom-sep7-banner--signed" role="status">
          <strong>Signed request</strong> from {safe(request.originDomain ?? '')}. The signature is
          not verified in this preview, so confirm the domain yourself.
        </p>
      ) : (
        <p className="loom-sep7-banner loom-sep7-banner--warning" role="alert">
          <strong>Unsigned request</strong>. Anyone can create this link. Only continue if you
          trust where you found it.
        </p>
      )}
      {mismatch ? (
        <p className="loom-sep7-banner loom-sep7-banner--warning" role="alert">
          <strong>Network mismatch</strong>: this link targets{' '}
          {describePassphrase(request.networkPassphrase)} but this app is connected to{' '}
          {String(network)}.
        </p>
      ) : null}
      <dl className="loom-sep7-details">
        {request.operation === 'pay' ? (
          <PayDetails request={request} />
        ) : (
          <TxDetails request={request} />
        )}
        {request.originDomain ? (
          <Detail label="Origin domain">{request.originDomain}</Detail>
        ) : null}
        {request.message ? <Detail label="Message">{safe(request.message)}</Detail> : null}
        {request.callback ? <Detail label="Callback">{safe(request.callback)}</Detail> : null}
        <Detail label="Network">{describePassphrase(request.networkPassphrase)}</Detail>
      </dl>
      {onApprove || onReject ? (
        <div className="loom-sep7-actions">
          {onApprove ? (
            <button type="button" className="loom-sep7-button" onClick={() => onApprove(request)}>
              Approve
            </button>
          ) : null}
          {onReject ? (
            <button
              type="button"
              className="loom-sep7-button loom-sep7-button--ghost"
              onClick={onReject}
            >
              Reject
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
