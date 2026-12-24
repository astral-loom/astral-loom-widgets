import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Address,
  Asset,
  FeeBumpTransaction,
  TransactionBuilder,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import './ConfirmTransactionModal.css';

export interface ConfirmTransactionModalProps {
  isOpen: boolean;
  xdr: string;
  network: NetworkName;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  title?: string;
  className?: string;
}

interface OperationPreview {
  type: string;
  fields: [string, string][];
  warnings: string[];
}

function readable(value: unknown): string {
  if (value instanceof Asset) {
    return value.isNative() ? 'XLM' : value.getCode() + ' (' + value.getIssuer() + ')';
  }
  if (value instanceof Uint8Array) {
    return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  if (Array.isArray(value)) return value.map(readable).join(', ');
  if (value && typeof value === 'object') {
    return (
      JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? item.toString() : item)) ??
      String(value)
    );
  }
  return String(value);
}

function decode(envelope: string, network: NetworkName) {
  const parsed = TransactionBuilder.fromXDR(envelope, NETWORK_PRESETS[network].networkPassphrase);
  const bumped = parsed instanceof FeeBumpTransaction;
  const tx = bumped ? parsed.innerTransaction : parsed;
  const warnings: string[] = [];
  const maxTime = BigInt(tx.timeBounds?.maxTime ?? '0');
  const deadline = maxTime === 0n ? null : maxTime * 1000n;
  if (deadline === null) {
    warnings.push('Infinite timeout: this transaction has no time-based expiration.');
  }
  const operations: OperationPreview[] = tx.operations.map((operation) => {
    const fields: [string, string][] = [];
    const risks: string[] = [];
    for (const [key, value] of Object.entries(operation)) {
      if (key === 'type' || value === undefined) continue;
      if (key === 'func' && operation.type === 'invokeHostFunction') {
        const fn = operation.func;
        fields.push(['Host function', fn.type]);
        if (fn.type === 'hostFunctionTypeInvokeContract') {
          const call = fn.value;
          fields.push(['Contract', Address.fromScAddress(call.contractAddress).toString()]);
          fields.push(['Function', call.functionName.toString()]);
          fields.push([
            'Arguments',
            readable(
              call.args.map((arg: xdr.ScVal) => {
                try {
                  return scValToNative(arg);
                } catch {
                  return arg.toXDR('base64');
                }
              }),
            ),
          ]);
        } else {
          fields.push(['Host function XDR', fn.toXDR('base64')]);
        }
      } else if (key === 'auth' && operation.type === 'invokeHostFunction') {
        fields.push([
          'Authorization entries (XDR)',
          (value as xdr.SorobanAuthorizationEntry[])
            .map((entry) => entry.toXDR('base64'))
            .join(', ') || 'None',
        ]);
      } else {
        fields.push([key, readable(value)]);
      }
    }
    if (!operation.source) fields.unshift(['source', tx.source]);
    if (operation.type === 'accountMerge')
      risks.push(
        'Account merge: permanently removes the source account and transfers its remaining XLM.',
      );
    if (operation.type === 'setOptions' && operation.masterWeight === 0)
      risks.push(
        'Master weight 0: disables the master key and may permanently lock access to the account.',
      );
    if (operation.type === 'invokeHostFunction')
      risks.push(
        'Contract invocation: decoded arguments do not establish the full effects of contract execution. Review authorization and simulation separately.',
      );
    const supported = [
      'payment',
      'changeTrust',
      'pathPaymentStrictReceive',
      'pathPaymentStrictSend',
      'accountMerge',
      'setOptions',
      'invokeHostFunction',
    ];
    if (!supported.includes(operation.type))
      risks.push('Additional operation type: verify all displayed fields independently.');
    return { type: operation.type, fields, warnings: risks };
  });
  const fee = BigInt(parsed.fee);
  const feeXlm = `${fee / 10000000n}.${(fee % 10000000n).toString().padStart(7, '0')}`;
  const expiration =
    deadline === null
      ? 'No expiration (infinite timeout)'
      : deadline <= 8640000000000000n
        ? new Date(Number(deadline)).toISOString()
        : maxTime.toString() + ' Unix seconds';
  return {
    source: tx.source,
    feeSource: bumped ? parsed.feeSource : null,
    fee: fee.toString(),
    feeXlm,
    expiration,
    deadline,
    operations,
    warnings,
  };
}

function Review({
  xdr: envelope,
  network,
  onConfirm,
  onCancel,
  title = 'Confirm transaction',
  className = '',
}: Omit<ConfirmTransactionModalProps, 'isOpen'>): React.ReactElement {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [failed, setFailed] = useState(false);
  let preview: ReturnType<typeof decode> | null = null;
  try {
    preview = decode(envelope, network);
  } catch {
    // Fail closed on malformed or unsupported envelopes.
  }
  const risks = preview
    ? [...preview.warnings, ...preview.operations.flatMap((op) => op.warnings)]
    : [];
  const expired = preview?.deadline != null && preview.deadline <= BigInt(Date.now());
  useEffect(() => {
    mounted.current = true;
    const element = dialog.current;
    if (!element) return;
    const previous = element.ownerDocument.activeElement as HTMLElement | null;
    if (!element.open) {
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
    }
    element.focus();
    return () => {
      mounted.current = false;
      if (element.open && typeof element.close === 'function') element.close();
      else element.removeAttribute('open');
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  async function confirm() {
    if (
      !preview ||
      expired ||
      (preview.deadline !== null && preview.deadline <= BigInt(Date.now())) ||
      busy.current ||
      completed ||
      (risks.length > 0 && !acknowledged)
    ) {
      return;
    }
    busy.current = true;
    setConfirming(true);
    setFailed(false);
    try {
      await onConfirm();
      if (mounted.current) setCompleted(true);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      busy.current = false;
      if (mounted.current) setConfirming(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className={`loom-confirm-transaction ${className}`.trim()}
      aria-modal="true"
      aria-labelledby={id}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current) onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          if (!busy.current) onCancel();
          return;
        }
        if (event.key !== 'Tab') return;
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled])',
          ) ?? [],
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first || !last) {
          event.preventDefault();
          return;
        }
        const active = dialog.current?.ownerDocument.activeElement;
        if (event.shiftKey && (active === first || !controls.includes(active as HTMLElement))) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (active === last || !controls.includes(active as HTMLElement))
        ) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <h2 id={id}>{title}</h2>
      <p>
        Review the exact transaction before authorizing it. This preview does not verify signatures
        or guarantee execution.
      </p>
      {!preview ? (
        <p role="alert">Invalid or unsupported transaction XDR. Confirmation is disabled.</p>
      ) : (
        <>
          <dl>
            <dt>Source account</dt>
            <dd>{preview.source}</dd>
            <dt>Network (selected by application)</dt>
            <dd>
              <span className="loom-confirm-network">{network}</span>
            </dd>
            {preview.feeSource && (
              <>
                <dt>Fee payer</dt>
                <dd>{preview.feeSource}</dd>
              </>
            )}
            <dt>Maximum fee</dt>
            <dd>
              {preview.feeXlm} XLM ({preview.fee} stroops)
            </dd>
            <dt>Expiration</dt>
            <dd>{preview.expiration}</dd>
          </dl>
          {expired && <p role="alert">Transaction has expired.</p>}
          <h3>Operations ({preview.operations.length})</h3>
          <ol>
            {preview.operations.map((op, index) => (
              <li key={index}>
                <strong>{op.type}</strong>
                <dl>
                  {op.fields.map(([label, value], fieldIndex) => (
                    <React.Fragment key={fieldIndex}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
          {risks.length > 0 && (
            <section className="loom-confirm-warning">
              <div role="alert">
                <strong>Warning: review transaction risks</strong>
                <ul>
                  {risks.map((risk, index) => (
                    <li key={index}>{risk}</li>
                  ))}
                </ul>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={acknowledged}
                  disabled={confirming || completed}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />{' '}
                I understand the risks and have reviewed this transaction.
              </label>
            </section>
          )}
        </>
      )}
      {failed && (
        <p role="alert">Confirmation failed. Review the transaction before trying again.</p>
      )}
      {completed && <p role="status">Confirmation completed.</p>}
      <div className="loom-confirm-actions">
        <button type="button" disabled={confirming} onClick={onCancel}>
          {completed ? 'Close' : 'Cancel'}
        </button>
        <button
          type="button"
          disabled={
            !preview || expired || confirming || completed || (risks.length > 0 && !acknowledged)
          }
          onClick={() => void confirm()}
        >
          {confirming && <span className="loom-confirm-spinner" aria-hidden="true" />}
          {confirming ? 'Confirming…' : 'Confirm'}
        </button>
      </div>
      {confirming && <p role="status">Confirmation in progress.</p>}
    </dialog>
  );
}

export function ConfirmTransactionModal({
  isOpen,
  ...props
}: ConfirmTransactionModalProps): React.ReactElement | null {
  return isOpen ? <Review key={props.network + ':' + props.xdr} {...props} /> : null;
}
