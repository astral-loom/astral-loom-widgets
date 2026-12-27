import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, NetworkName } from '../network';
import { CopyButton } from '../primitives/CopyButton';
import './SignerProgressTracker.css';

export interface TrackedSigner {
  /** Stellar Ed25519 public key (G... StrKey) */
  key: string;
  /** Signer weight */
  weight: number;
  /** Optional human-readable label */
  label?: string;
}

export interface SignerProgressTrackerProps {
  /** Base64 transaction envelope XDR (may be partially signed) */
  xdr: string;
  network: NetworkName;
  signers: TrackedSigner[];
  /** Cumulative signer weight needed to authorize the transaction */
  requiredWeight: number;
  /** Request a co-signature; parent is expected to pass the updated xdr back */
  onSign?: () => Promise<void>;
  /** Submit the fully-signed XDR */
  onSubmit?: (xdr: string) => Promise<void>;
  className?: string;
}

export interface SignatureAnalysis {
  /** Hex transaction hash */
  hash: string;
  /** Set of listed signer keys whose signature cryptographically verified */
  verifiedKeys: Set<string>;
  /** Sum of weights of verified, de-duplicated signers */
  collectedWeight: number;
}

/**
 * Decode an envelope and verify each DecoratedSignature against the listed signers.
 * Throws if the XDR cannot be decoded.
 */
export function analyzeSignatures(
  xdr: string,
  network: NetworkName,
  signers: TrackedSigner[],
): SignatureAnalysis {
  const passphrase = NETWORK_PRESETS[network].networkPassphrase;
  const tx = TransactionBuilder.fromXDR(xdr, passphrase);
  const hashBuf = tx.hash();

  const keypairs = new Map<string, { kp: Keypair; weight: number }>();
  for (const s of signers) {
    if (keypairs.has(s.key)) continue; // duplicate listing counts once
    try {
      keypairs.set(s.key, { kp: Keypair.fromPublicKey(s.key), weight: s.weight });
    } catch {
      // invalid key can never verify
    }
  }

  const verifiedKeys = new Set<string>();
  for (const sig of tx.signatures) {
    const hint = sig.hint.toBytes();
    const signature = sig.signature;
    for (const [key, { kp }] of keypairs) {
      if (verifiedKeys.has(key)) continue;
      if (!bytesEqual(kp.signatureHint(), hint)) continue;
      try {
        if (kp.verify(hashBuf, signature)) verifiedKeys.add(key);
      } catch {
        // malformed signature bytes never verify
      }
    }
  }

  let collectedWeight = 0;
  for (const key of verifiedKeys) {
    const w = keypairs.get(key)?.weight ?? 0;
    if (Number.isFinite(w) && w > 0) collectedWeight += w;
  }

  return { hash: toHex(hashBuf), verifiedKeys, collectedWeight };
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function shortKey(key: string): string {
  return key.length <= 12 ? key : `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function SignerProgressTracker({
  xdr,
  network,
  signers,
  requiredWeight,
  onSign,
  onSubmit,
  className = '',
}: SignerProgressTrackerProps): React.ReactElement {
  const [busy, setBusy] = useState<'sign' | 'submit' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // A new envelope invalidates prior submit state.
  useEffect(() => {
    setSubmitted(false);
    setActionError(null);
  }, [xdr, network]);

  const analysis = useMemo<
    { ok: true; value: SignatureAnalysis } | { ok: false; error: string }
  >(() => {
    try {
      return { ok: true, value: analyzeSignatures(xdr, network, signers) };
    } catch {
      return { ok: false, error: 'Invalid or malformed transaction XDR for this network.' };
    }
  }, [xdr, network, signers]);

  const run = useCallback(async (kind: 'sign' | 'submit', fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setActionError(null);
    try {
      await fn();
      if (kind === 'submit' && mountedRef.current) setSubmitted(true);
    } catch (err) {
      if (mountedRef.current) {
        setActionError(
          errorMessage(err, kind === 'sign' ? 'Signing failed.' : 'Submission failed.'),
        );
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  }, []);

  const collected = analysis.ok ? analysis.value.collectedWeight : 0;
  const verified = analysis.ok ? analysis.value.verifiedKeys : new Set<string>();
  const required = Number.isFinite(requiredWeight) && requiredWeight > 0 ? requiredWeight : 0;
  const pct = required === 0 ? 100 : Math.min(100, Math.round((collected / required) * 100));
  const thresholdMet = analysis.ok && collected >= required;
  const canSubmit = thresholdMet && !!onSubmit && busy === null && !submitted;

  const seen = new Set<string>();
  const rows = signers.filter((s) => (seen.has(s.key) ? false : (seen.add(s.key), true)));

  return (
    <section
      className={`loom-signer-progress ${className}`.trim()}
      aria-label="Transaction signing progress"
    >
      <header className="loom-signer-progress-header">
        <h3>Signing progress</h3>
        <span
          className={`loom-signer-progress-pill${thresholdMet ? ' loom-signer-progress-pill--met' : ''}`}
        >
          {collected} / {required}
        </span>
      </header>

      {!analysis.ok ? (
        <p className="loom-signer-progress-error" role="alert">
          {analysis.error}
        </p>
      ) : (
        <>
          <div
            className="loom-signer-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={required}
            aria-valuenow={Math.min(collected, required)}
            aria-label="Collected signer weight"
          >
            <div
              className="loom-signer-progress-fill"
              ref={(node) => {
                if (node) node.style.width = `${pct}%`;
              }}
            />
          </div>
          <p className="loom-signer-progress-hash" title={analysis.value.hash}>
            Tx hash: <code>{shortKey(analysis.value.hash)}</code>
          </p>
        </>
      )}

      <ul className="loom-signer-progress-list">
        {rows.map((s) => {
          const signed = verified.has(s.key);
          return (
            <li
              key={s.key}
              className={`loom-signer-progress-item${signed ? ' loom-signer-progress-item--signed' : ''}`}
            >
              <span className="loom-signer-progress-mark" aria-hidden="true">
                {signed ? '✓' : '○'}
              </span>
              <span className="loom-signer-progress-name">
                {s.label ? <strong>{s.label}</strong> : null}
                <code title={s.key}>{shortKey(s.key)}</code>
              </span>
              <span className="loom-signer-progress-weight">w{s.weight}</span>
              <span className="loom-signer-progress-status">{signed ? 'Signed' : 'Pending'}</span>
            </li>
          );
        })}
      </ul>

      {actionError ? (
        <p className="loom-signer-progress-error" role="alert">
          {actionError}
        </p>
      ) : null}
      {submitted ? (
        <p className="loom-signer-progress-success" role="status">
          Transaction submitted.
        </p>
      ) : null}

      <div className="loom-signer-progress-actions">
        <CopyButton
          value={xdr}
          label="Copy XDR"
          ariaLabel="Copy transaction XDR"
          className="loom-signer-progress-btn"
        />
        {onSign ? (
          <button
            type="button"
            className="loom-signer-progress-btn"
            disabled={!analysis.ok || busy !== null}
            onClick={() => void run('sign', onSign)}
          >
            {busy === 'sign' ? 'Signing…' : 'Co-sign'}
          </button>
        ) : null}
        <button
          type="button"
          className="loom-signer-progress-btn loom-signer-progress-btn--primary"
          disabled={!canSubmit}
          onClick={() => onSubmit && void run('submit', () => onSubmit(xdr))}
        >
          {busy === 'submit' ? 'Submitting…' : 'Submit'}
        </button>
      </div>
    </section>
  );
}
