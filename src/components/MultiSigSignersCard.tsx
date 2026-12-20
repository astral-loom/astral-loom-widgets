import React, { useEffect, useMemo, useState } from 'react';
import { Horizon } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { CopyButton, EmptyState, Skeleton, StatusBadge } from '../primitives';
import './MultiSigSignersCard.css';

export interface MultiSigSigner {
  key: string;
  weight: number;
  type?: string;
}

export interface MultiSigThresholds {
  low_threshold: number;
  med_threshold: number;
  high_threshold: number;
}

export interface MultiSigSignersCardProps {
  publicKey: string;
  network?: NetworkName;
  horizonUrl?: string;
  signers?: MultiSigSigner[];
  thresholds?: MultiSigThresholds;
  className?: string;
}

function signerType(signer: MultiSigSigner): string {
  if (signer.type) return signer.type;
  switch (signer.key[0]) {
    case 'G':
      return 'Ed25519';
    case 'T':
      return 'PreAuthTx';
    case 'X':
      return 'Sha256Hash';
    case 'P':
      return 'SignedPayload';
    default:
      return 'Unknown';
  }
}

export function MultiSigSignersCard({
  publicKey,
  network = 'testnet',
  horizonUrl,
  signers: suppliedSigners,
  thresholds: suppliedThresholds,
  className = '',
}: MultiSigSignersCardProps): React.ReactElement {
  const controlled = suppliedSigners !== undefined && suppliedThresholds !== undefined;
  const [remote, setRemote] = useState<{
    signers: MultiSigSigner[];
    thresholds: MultiSigThresholds;
  } | null>(null);
  const [loading, setLoading] = useState(!controlled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (controlled) {
      setLoading(false);
      setError(null);
      return;
    }
    if (!publicKey) {
      setLoading(false);
      setError('A Stellar public key is required.');
      return;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);
    setRemote(null);
    const server = new Horizon.Server(horizonUrl || NETWORK_PRESETS[network].horizonUrl);
    void server
      .loadAccount(publicKey)
      .then((account) => {
        if (!active || controller.signal.aborted) return;
        setRemote({
          signers: account.signers.map((signer) => ({
            key: signer.key,
            weight: signer.weight,
            type: signer.type,
          })),
          thresholds: {
            low_threshold: account.thresholds.low_threshold,
            med_threshold: account.thresholds.med_threshold,
            high_threshold: account.thresholds.high_threshold,
          },
        });
      })
      .catch((cause: unknown) => {
        if (active && !controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Unable to load account signers.');
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [publicKey, network, horizonUrl, controlled]);

  const signers = suppliedSigners ?? remote?.signers ?? [];
  const thresholds = suppliedThresholds ?? remote?.thresholds;
  const totalWeight = useMemo(
    () => signers.reduce((total, signer) => total + Math.max(0, signer.weight), 0),
    [signers],
  );

  if (loading)
    return (
      <Skeleton
        label="Loading multisignature configuration..."
        className={`loom-multisig-card ${className}`.trim()}
      />
    );
  if (error)
    return (
      <EmptyState variant="error" className={`loom-multisig-card ${className}`.trim()}>
        {error}
      </EmptyState>
    );
  if (!thresholds)
    return (
      <EmptyState className={`loom-multisig-card ${className}`.trim()}>
        No signer configuration available.
      </EmptyState>
    );

  const thresholdRows = [
    { label: 'Low', value: thresholds.low_threshold },
    { label: 'Medium', value: thresholds.med_threshold },
    { label: 'High', value: thresholds.high_threshold },
  ];

  return (
    <section
      className={`loom-multisig-card ${className}`.trim()}
      aria-label="Multisignature configuration"
    >
      <header className="loom-multisig-header">
        <div>
          <h3>Account signers</h3>
          <p>
            {signers.length} signer{signers.length === 1 ? '' : 's'} · {totalWeight} total weight
          </p>
        </div>
        <StatusBadge variant="accent">{totalWeight} weight</StatusBadge>
      </header>
      <div className="loom-multisig-thresholds" aria-label="Operation thresholds">
        {thresholdRows.map((row) => (
          <div className="loom-multisig-threshold" key={row.label}>
            <div className="loom-multisig-threshold-heading">
              <span>{row.label} threshold</span>
              <strong>{row.value}</strong>
            </div>
            <div
              className="loom-multisig-track"
              role="meter"
              aria-label={`${row.label} threshold`}
              aria-valuemin={0}
              aria-valuemax={Math.max(totalWeight, row.value, 1)}
              aria-valuenow={Math.min(totalWeight, row.value)}
            >
              <span
                ref={(node) => {
                  if (node) node.style.width = `${row.value === 0 ? 100 : Math.min(100, (totalWeight / row.value) * 100)}%`;
                }}
              />
            </div>
            <StatusBadge variant={totalWeight >= row.value ? 'success' : 'danger'}>
              {totalWeight >= row.value ? 'Weight available' : 'Insufficient weight'}
            </StatusBadge>
          </div>
        ))}
      </div>
      <ul className="loom-multisig-list">
        {signers.map((signer) => {
          const masterLocked = signer.key === publicKey && signer.weight === 0;
          return (
            <li className="loom-multisig-signer" key={signer.key}>
              <div className="loom-multisig-signer-info">
                <code title={signer.key}>{signer.key}</code>
                <div className="loom-multisig-tags">
                  <StatusBadge variant="neutral">{signerType(signer)}</StatusBadge>
                  {masterLocked && <StatusBadge variant="danger">Master key locked</StatusBadge>}
                </div>
              </div>
              <div className="loom-multisig-signer-actions">
                <strong>Weight {signer.weight}</strong>
                <CopyButton value={signer.key} ariaLabel={`Copy signer key ${signer.key}`} />
              </div>
            </li>
          );
        })}
      </ul>
      {signers.length === 0 && (
        <p className="loom-multisig-empty">This account has no additional signers.</p>
      )}
    </section>
  );
}
