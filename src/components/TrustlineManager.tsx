import React, { useEffect, useId, useRef, useState } from 'react';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { EmptyState, Skeleton, StatusBadge } from '../primitives';
import { cancelOnAbort, withExponentialRetry } from '../utils/retry';
import { AssetBadge } from './AssetBadge';
import './TrustlineManager.css';

export interface TrustlineItem {
  /** Issued asset code (1–12 alphanumeric characters) */
  assetCode: string;
  /** Asset issuer's 56-character G-prefixed Stellar public key */
  assetIssuer: string;
  /** Current asset balance as a decimal string */
  balance: string;
  /** Trustline limit as a decimal string */
  limit: string;
  /** Open buying liabilities as a decimal string */
  buyingLiabilities?: string;
  /** Open selling liabilities as a decimal string */
  sellingLiabilities?: string;
  /** Whether the trustline is authorized to transact */
  isAuthorized?: boolean;
  /** Whether the trustline is authorized to maintain liabilities */
  isAuthorizedToMaintainLiabilities?: boolean;
  /** Whether clawback is enabled on this trustline */
  isClawbackEnabled?: boolean;
  /** Optional URL to the asset's icon */
  iconUrl?: string;
}

export interface AddTrustlineParams {
  assetCode: string;
  assetIssuer: string;
  limit?: string;
}

export interface RemoveTrustlineParams {
  assetCode: string;
  assetIssuer: string;
}

export interface TrustlineManagerProps {
  /** Stellar public key used to fetch trustlines from Horizon when `trustlines` is not provided */
  publicKey?: string;
  /** Controlled list of trustlines. When provided, Horizon fetching is skipped. */
  trustlines?: TrustlineItem[];
  /** Stellar network preset for Horizon fetching (default: 'testnet') */
  network?: NetworkName;
  /** Optional custom Horizon server URL */
  horizonUrl?: string;
  /** Callback invoked when adding a new trustline */
  onAddTrustline?: (params: AddTrustlineParams) => Promise<void> | void;
  /** Callback invoked when removing a zero-balance, zero-liability trustline */
  onRemoveTrustline?: (params: RemoveTrustlineParams) => Promise<void> | void;
  /** Disable all interactive controls */
  disabled?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

type HorizonBalance = NonNullable<Horizon.AccountResponse['balances']>[number];

function trustlineKey(assetCode: string, assetIssuer: string): string {
  return `${assetCode}:${assetIssuer}`;
}

function parseAmount(value?: string): number {
  if (value === undefined || value.trim() === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function getRemoveDisabledReason(trustline: TrustlineItem): string | null {
  const hasBalance = parseAmount(trustline.balance) > 0;
  const hasLiabilities =
    parseAmount(trustline.buyingLiabilities) > 0 || parseAmount(trustline.sellingLiabilities) > 0;

  if (hasBalance && hasLiabilities) {
    return 'Cannot remove trustline: balance must be 0 and open liabilities must be cleared.';
  }
  if (hasBalance) {
    return 'Cannot remove trustline: balance must be 0 before removing.';
  }
  if (hasLiabilities) {
    return 'Cannot remove trustline: open buying or selling liabilities must be cleared.';
  }
  return null;
}

function getAuthBadge(trustline: TrustlineItem): {
  label: string;
  variant: 'success' | 'danger' | 'neutral';
} {
  if (trustline.isAuthorized === false) {
    if (trustline.isAuthorizedToMaintainLiabilities) {
      return { label: 'Maintain Liabilities', variant: 'neutral' };
    }
    return { label: 'Unauthorized', variant: 'danger' };
  }
  return { label: 'Authorized', variant: 'success' };
}

function mapHorizonBalancesToTrustlines(balances: HorizonBalance[]): TrustlineItem[] {
  const result: TrustlineItem[] = [];
  for (const b of balances) {
    if (b.asset_type === 'credit_alphanum4' || b.asset_type === 'credit_alphanum12') {
      result.push({
        assetCode: b.asset_code,
        assetIssuer: b.asset_issuer,
        balance: b.balance,
        limit: b.limit,
        buyingLiabilities: b.buying_liabilities,
        sellingLiabilities: b.selling_liabilities,
        isAuthorized: b.is_authorized,
        isAuthorizedToMaintainLiabilities: b.is_authorized_to_maintain_liabilities,
        isClawbackEnabled: b.is_clawback_enabled,
      });
    }
  }
  return result;
}

export function TrustlineManager({
  publicKey,
  trustlines: controlledTrustlines,
  network = 'testnet',
  horizonUrl,
  onAddTrustline,
  onRemoveTrustline,
  disabled = false,
  className = '',
}: TrustlineManagerProps): React.ReactElement {
  const isControlled = controlledTrustlines !== undefined;

  const [fetchedTrustlines, setFetchedTrustlines] = useState<TrustlineItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshCount, setRefreshCount] = useState<number>(0);

  const [assetCode, setAssetCode] = useState<string>('');
  const [assetIssuer, setAssetIssuer] = useState<string>('');
  const [limit, setLimit] = useState<string>('');
  const [addError, setAddError] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState<boolean>(false);

  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const idPrefix = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (isControlled) {
      setLoading(false);
      setFetchError(null);
      return;
    }

    if (!publicKey) {
      setFetchedTrustlines([]);
      setFetchError('No Stellar public key provided.');
      setLoading(false);
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(publicKey)) {
      setFetchedTrustlines([]);
      setFetchError('Invalid Stellar public key.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    async function fetchTrustlines() {
      setLoading(true);
      setFetchError(null);

      try {
        const url = horizonUrl || NETWORK_PRESETS[network].horizonUrl;
        const server = new Horizon.Server(url);
        cancelOnAbort(server.httpClient, signal);
        const account = await withExponentialRetry(
          () =>
            server
              .accounts()
              .accountId(publicKey as string)
              .call(),
          { signal },
        );

        if (!signal.aborted) {
          setFetchedTrustlines(mapHorizonBalancesToTrustlines(account.balances));
        }
      } catch (err: unknown) {
        if (!signal.aborted) {
          const message = err instanceof Error ? err.message : 'Failed to fetch trustlines.';
          setFetchError(message);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchTrustlines();

    return () => {
      controller.abort();
    };
  }, [isControlled, publicKey, network, horizonUrl, refreshCount]);

  const activeTrustlines = isControlled ? controlledTrustlines : fetchedTrustlines;

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || submittingAdd || !onAddTrustline) return;

    setAddError(null);
    setActionError(null);

    const trimmedCode = assetCode.trim();
    const trimmedIssuer = assetIssuer.trim();
    const trimmedLimit = limit.trim();

    if (trimmedCode.toUpperCase() === 'XLM') {
      setAddError('Native XLM does not require a trustline.');
      return;
    }

    if (!/^[A-Za-z0-9]{1,12}$/.test(trimmedCode)) {
      setAddError('Asset code must be 1–12 alphanumeric characters.');
      return;
    }

    if (!StrKey.isValidEd25519PublicKey(trimmedIssuer)) {
      setAddError('Issuer must be a valid 56-character G-prefixed Stellar public key.');
      return;
    }

    const isDuplicate = activeTrustlines.some(
      (t) =>
        t.assetCode.toUpperCase() === trimmedCode.toUpperCase() && t.assetIssuer === trimmedIssuer,
    );
    if (isDuplicate) {
      setAddError(`Trustline for ${trimmedCode} already exists.`);
      return;
    }

    if (trimmedLimit !== '') {
      if (!/^\d+(\.\d{1,7})?$/.test(trimmedLimit) || Number(trimmedLimit) <= 0) {
        setAddError('Limit must be a positive number with up to 7 decimal places.');
        return;
      }
    }

    setSubmittingAdd(true);
    try {
      const params: AddTrustlineParams = trimmedLimit
        ? { assetCode: trimmedCode, assetIssuer: trimmedIssuer, limit: trimmedLimit }
        : { assetCode: trimmedCode, assetIssuer: trimmedIssuer };
      await onAddTrustline(params);
      if (mountedRef.current) {
        setAssetCode('');
        setAssetIssuer('');
        setLimit('');
        if (!isControlled) {
          setRefreshCount((c) => c + 1);
        }
      }
    } catch (err: unknown) {
      if (mountedRef.current) {
        setAddError(err instanceof Error ? err.message : 'Failed to add trustline.');
      }
    } finally {
      if (mountedRef.current) {
        setSubmittingAdd(false);
      }
    }
  };

  const handleRemove = async (trustline: TrustlineItem) => {
    if (disabled || removingKey || submittingAdd || !onRemoveTrustline) return;
    if (getRemoveDisabledReason(trustline) !== null) return;

    const key = trustlineKey(trustline.assetCode, trustline.assetIssuer);
    setActionError(null);
    setRemovingKey(key);
    try {
      await onRemoveTrustline({
        assetCode: trustline.assetCode,
        assetIssuer: trustline.assetIssuer,
      });
      if (mountedRef.current && !isControlled) {
        setRefreshCount((c) => c + 1);
      }
    } catch (err: unknown) {
      if (mountedRef.current) {
        setActionError(err instanceof Error ? err.message : 'Failed to remove trustline.');
      }
    } finally {
      if (mountedRef.current) {
        setRemovingKey(null);
      }
    }
  };

  const codeInputId = `${idPrefix}-asset-code`;
  const issuerInputId = `${idPrefix}-asset-issuer`;
  const limitInputId = `${idPrefix}-asset-limit`;

  return (
    <section
      className={`loom-trustline-manager ${className}`.trim()}
      aria-label="Stellar Asset Trustlines"
    >
      <div className="loom-trustline-header">
        <h3>Trustlines ({activeTrustlines.length})</h3>
        {!isControlled && <StatusBadge variant="accent">{network}</StatusBadge>}
      </div>

      {actionError && (
        <div className="loom-trustline-alert" role="alert">
          {actionError}
        </div>
      )}

      <div className="loom-trustline-section">
        {loading && (
          <Skeleton as="p" label="Loading trustlines..." className="loom-trustline-status" />
        )}

        {fetchError && (
          <EmptyState variant="error" className="loom-trustline-status">
            {fetchError}
          </EmptyState>
        )}

        {!loading && !fetchError && activeTrustlines.length === 0 && (
          <EmptyState as="p" className="loom-trustline-status">
            No asset trustlines found.
          </EmptyState>
        )}

        {!loading && !fetchError && activeTrustlines.length > 0 && (
          <ul className="loom-trustline-list">
            {activeTrustlines.map((trustline, index) => {
              const key = trustlineKey(trustline.assetCode, trustline.assetIssuer);
              const authBadge = getAuthBadge(trustline);
              const removeReason = getRemoveDisabledReason(trustline);
              const isRemoving = removingKey === key;
              const reasonId = `${idPrefix}-remove-reason-${index}`;
              const removeDisabled =
                disabled ||
                Boolean(removingKey) ||
                submittingAdd ||
                Boolean(removeReason) ||
                !onRemoveTrustline;

              return (
                <li key={key} className="loom-trustline-row">
                  <div className="loom-trustline-row-main">
                    <AssetBadge
                      assetCode={trustline.assetCode}
                      issuer={trustline.assetIssuer}
                      {...(trustline.iconUrl !== undefined ? { iconUrl: trustline.iconUrl } : {})}
                      size="sm"
                    />
                    <div className="loom-trustline-badges">
                      <StatusBadge variant={authBadge.variant}>{authBadge.label}</StatusBadge>
                      {trustline.isClawbackEnabled && (
                        <StatusBadge variant="neutral">Clawback</StatusBadge>
                      )}
                    </div>
                  </div>

                  <div className="loom-trustline-meta">
                    <div className="loom-trustline-stat">
                      <span className="loom-trustline-stat-label">Balance</span>
                      <span className="loom-trustline-stat-value">{trustline.balance}</span>
                    </div>
                    <div className="loom-trustline-stat">
                      <span className="loom-trustline-stat-label">Limit</span>
                      <span className="loom-trustline-stat-value">{trustline.limit}</span>
                    </div>
                    <div className="loom-trustline-actions">
                      <button
                        type="button"
                        className="loom-trustline-btn loom-trustline-btn--danger"
                        disabled={removeDisabled}
                        title={removeReason ?? 'Remove trustline to reclaim 0.5 XLM base reserve'}
                        aria-label={`Remove ${trustline.assetCode} trustline`}
                        aria-describedby={removeReason ? reasonId : undefined}
                        onClick={() => void handleRemove(trustline)}
                      >
                        {isRemoving ? 'Removing...' : 'Remove'}
                      </button>
                    </div>
                  </div>

                  {removeReason && (
                    <p id={reasonId} className="loom-trustline-remove-hint">
                      {removeReason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form
        className="loom-trustline-form"
        onSubmit={(e) => void handleAddSubmit(e)}
        noValidate
        aria-label="Add Trustline"
      >
        <h4>Add Trustline</h4>
        <p className="loom-trustline-reserve-notice">
          Adding a trustline locks a <strong>+0.5 XLM</strong> base reserve, which is reclaimed when
          the trustline is removed.
        </p>

        <div className="loom-trustline-form-grid">
          <div className="loom-trustline-field">
            <label htmlFor={codeInputId}>Asset Code</label>
            <input
              id={codeInputId}
              type="text"
              className="loom-trustline-input"
              placeholder="USDC"
              maxLength={12}
              value={assetCode}
              onChange={(e) => {
                setAssetCode(e.target.value);
                if (addError) setAddError(null);
              }}
              disabled={disabled || submittingAdd}
              aria-invalid={Boolean(addError)}
            />
          </div>

          <div className="loom-trustline-field">
            <label htmlFor={issuerInputId}>Issuer Public Key</label>
            <input
              id={issuerInputId}
              type="text"
              className="loom-trustline-input"
              placeholder="G..."
              value={assetIssuer}
              onChange={(e) => {
                setAssetIssuer(e.target.value);
                if (addError) setAddError(null);
              }}
              disabled={disabled || submittingAdd}
              aria-invalid={Boolean(addError)}
            />
          </div>

          <div className="loom-trustline-field">
            <label htmlFor={limitInputId}>Limit (optional)</label>
            <input
              id={limitInputId}
              type="text"
              inputMode="decimal"
              className="loom-trustline-input"
              placeholder="Max"
              value={limit}
              onChange={(e) => {
                setLimit(e.target.value);
                if (addError) setAddError(null);
              }}
              disabled={disabled || submittingAdd}
              aria-invalid={Boolean(addError)}
            />
          </div>
        </div>

        {addError && (
          <p className="loom-trustline-inline-error" role="alert">
            {addError}
          </p>
        )}

        <div className="loom-trustline-form-footer">
          <button
            type="submit"
            className="loom-trustline-btn loom-trustline-btn--primary"
            disabled={disabled || submittingAdd || !onAddTrustline}
          >
            {submittingAdd ? 'Adding...' : 'Add Trustline'}
          </button>
        </div>
      </form>
    </section>
  );
}
