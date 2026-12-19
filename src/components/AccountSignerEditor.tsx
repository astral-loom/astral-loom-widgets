import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import './AccountSignerEditor.css';

export interface AccountSigner {
  /** Stellar Ed25519 public key (56-character G-prefixed StrKey) */
  key: string;
  /** Signer weight in range 1..255 */
  weight: number;
}

export interface AccountThresholds {
  masterWeight: number;
  lowThreshold: number;
  medThreshold: number;
  highThreshold: number;
}

export interface SignerUpdatePlan {
  added: AccountSigner[];
  updated: AccountSigner[];
  removed: string[];
  thresholds: AccountThresholds;
  thresholdsChanged: boolean;
}

export interface AccountSignerEditorProps {
  /** Current account signers (excluding master key) */
  currentSigners: AccountSigner[];
  /** Current master weight and low/med/high thresholds */
  currentThresholds: AccountThresholds;
  /** Called with the minimal signer/threshold diff when submitted */
  onSubmit: (diff: SignerUpdatePlan) => Promise<void> | void;
  /** Disable all editing and submission controls */
  disabled?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

interface DraftThresholds {
  masterWeight: string;
  lowThreshold: string;
  medThreshold: string;
  highThreshold: string;
}

interface DraftSigner {
  key: string;
  weight: string;
}

function truncateSignerKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function parseBoundedInt(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < min || num > max) return null;
  return num;
}

export function computeSignerUpdatePlan(
  currentSigners: AccountSigner[],
  nextSigners: AccountSigner[],
  currentThresholds: AccountThresholds,
  nextThresholds: AccountThresholds,
): SignerUpdatePlan {
  const currentMap = new Map<string, number>();
  for (const s of currentSigners) {
    currentMap.set(s.key, s.weight);
  }

  const nextMap = new Map<string, number>();
  for (const s of nextSigners) {
    nextMap.set(s.key, s.weight);
  }

  const added: AccountSigner[] = [];
  const updated: AccountSigner[] = [];
  const removed: string[] = [];

  for (const [key, weight] of nextMap.entries()) {
    const prevWeight = currentMap.get(key);
    if (prevWeight === undefined) {
      added.push({ key, weight });
    } else if (prevWeight !== weight) {
      updated.push({ key, weight });
    }
  }

  for (const key of currentMap.keys()) {
    if (!nextMap.has(key)) {
      removed.push(key);
    }
  }

  const thresholdsChanged =
    currentThresholds.masterWeight !== nextThresholds.masterWeight ||
    currentThresholds.lowThreshold !== nextThresholds.lowThreshold ||
    currentThresholds.medThreshold !== nextThresholds.medThreshold ||
    currentThresholds.highThreshold !== nextThresholds.highThreshold;

  return {
    added,
    updated,
    removed,
    thresholds: nextThresholds,
    thresholdsChanged,
  };
}

export function AccountSignerEditor({
  currentSigners,
  currentThresholds,
  onSubmit,
  disabled = false,
  className = '',
}: AccountSignerEditorProps): React.ReactElement {
  const [draftSigners, setDraftSigners] = useState<DraftSigner[]>(() =>
    currentSigners.map((s) => ({ key: s.key, weight: String(s.weight) })),
  );
  const [draftThresholds, setDraftThresholds] = useState<DraftThresholds>(() => ({
    masterWeight: String(currentThresholds.masterWeight),
    lowThreshold: String(currentThresholds.lowThreshold),
    medThreshold: String(currentThresholds.medThreshold),
    highThreshold: String(currentThresholds.highThreshold),
  }));

  const [newSignerKey, setNewSignerKey] = useState('');
  const [newSignerWeight, setNewSignerWeight] = useState('1');
  const [addError, setAddError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const idPrefix = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const parsedThresholds = useMemo(() => {
    const masterWeight = parseBoundedInt(draftThresholds.masterWeight, 0, 255);
    const lowThreshold = parseBoundedInt(draftThresholds.lowThreshold, 0, 255);
    const medThreshold = parseBoundedInt(draftThresholds.medThreshold, 0, 255);
    const highThreshold = parseBoundedInt(draftThresholds.highThreshold, 0, 255);
    return { masterWeight, lowThreshold, medThreshold, highThreshold };
  }, [draftThresholds]);

  const thresholdErrors = useMemo(() => {
    const errors: Partial<Record<keyof DraftThresholds, string>> = {};
    if (parsedThresholds.masterWeight === null) errors.masterWeight = 'Must be an integer 0–255.';
    if (parsedThresholds.lowThreshold === null) errors.lowThreshold = 'Must be an integer 0–255.';
    if (parsedThresholds.medThreshold === null) errors.medThreshold = 'Must be an integer 0–255.';
    if (parsedThresholds.highThreshold === null) errors.highThreshold = 'Must be an integer 0–255.';
    return errors;
  }, [parsedThresholds]);

  const parsedSigners = useMemo(() => {
    return draftSigners.map((s) => ({
      key: s.key,
      weight: parseBoundedInt(s.weight, 1, 255),
    }));
  }, [draftSigners]);

  const hasInvalidSignerWeight = parsedSigners.some((s) => s.weight === null);
  const hasInvalidThresholds = Object.keys(thresholdErrors).length > 0;

  const totalWeight = useMemo(() => {
    const master = parsedThresholds.masterWeight ?? 0;
    const signerSum = parsedSigners.reduce((sum, s) => sum + (s.weight ?? 0), 0);
    return master + signerSum;
  }, [parsedThresholds.masterWeight, parsedSigners]);

  const lockoutReasons = useMemo(() => {
    const reasons: string[] = [];
    if (parsedThresholds.highThreshold !== null && totalWeight < parsedThresholds.highThreshold) {
      reasons.push(
        `Total signer weight (${totalWeight}) is below high threshold (${parsedThresholds.highThreshold}).`,
      );
    }
    if (parsedThresholds.medThreshold !== null && totalWeight < parsedThresholds.medThreshold) {
      reasons.push(
        `Total signer weight (${totalWeight}) is below medium threshold (${parsedThresholds.medThreshold}).`,
      );
    }
    if (parsedThresholds.lowThreshold !== null && totalWeight < parsedThresholds.lowThreshold) {
      reasons.push(
        `Total signer weight (${totalWeight}) is below low threshold (${parsedThresholds.lowThreshold}).`,
      );
    }
    return reasons;
  }, [
    totalWeight,
    parsedThresholds.highThreshold,
    parsedThresholds.medThreshold,
    parsedThresholds.lowThreshold,
  ]);

  const isLockedOut = lockoutReasons.length > 0;

  const handleAddSigner = () => {
    setAddError(null);
    const trimmedKey = newSignerKey.trim();

    if (!StrKey.isValidEd25519PublicKey(trimmedKey)) {
      setAddError('Signer key must be a valid 56-character G-prefixed Stellar public key.');
      return;
    }

    if (draftSigners.some((s) => s.key === trimmedKey)) {
      setAddError('This signer is already in the list.');
      return;
    }

    const weight = parseBoundedInt(newSignerWeight, 1, 255);
    if (weight === null) {
      setAddError('Signer weight must be an integer between 1 and 255.');
      return;
    }

    setDraftSigners((prev) => [...prev, { key: trimmedKey, weight: String(weight) }]);
    setNewSignerKey('');
    setNewSignerWeight('1');
  };

  const handleSignerWeightChange = (key: string, value: string) => {
    setDraftSigners((prev) => prev.map((s) => (s.key === key ? { ...s, weight: value } : s)));
  };

  const handleRemoveSigner = (key: string) => {
    setDraftSigners((prev) => prev.filter((s) => s.key !== key));
  };

  const handleThresholdChange = (field: keyof DraftThresholds, value: string) => {
    setDraftThresholds((prev) => ({ ...prev, [field]: value }));
  };

  const canSubmit =
    !disabled && !submitting && !isLockedOut && !hasInvalidThresholds && !hasInvalidSignerWeight;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const { masterWeight, lowThreshold, medThreshold, highThreshold } = parsedThresholds;
    if (
      masterWeight === null ||
      lowThreshold === null ||
      medThreshold === null ||
      highThreshold === null
    ) {
      return;
    }

    const validSigners: AccountSigner[] = [];
    for (const s of parsedSigners) {
      if (s.weight === null) return;
      validSigners.push({ key: s.key, weight: s.weight });
    }

    const plan = computeSignerUpdatePlan(currentSigners, validSigners, currentThresholds, {
      masterWeight,
      lowThreshold,
      medThreshold,
      highThreshold,
    });

    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit(plan);
    } catch (err: unknown) {
      if (mountedRef.current) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to update signers.');
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const thresholdFields: ReadonlyArray<{ key: keyof DraftThresholds; label: string }> = [
    { key: 'masterWeight', label: 'Master Weight' },
    { key: 'lowThreshold', label: 'Low Threshold' },
    { key: 'medThreshold', label: 'Medium Threshold' },
    { key: 'highThreshold', label: 'High Threshold' },
  ];

  return (
    <form
      className={`loom-signer-editor ${className}`.trim()}
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
    >
      <div className="loom-signer-editor-header">
        <h3>Multi-Sig Signers &amp; Thresholds</h3>
        <span
          className={`loom-signer-weight-pill ${isLockedOut ? 'loom-signer-weight-pill--danger' : ''}`.trim()}
          data-testid="total-signer-weight"
        >
          Total Weight: {totalWeight}
        </span>
      </div>

      {isLockedOut && (
        <div className="loom-signer-alert" role="alert" data-testid="lockout-alert">
          <strong>Account Lockout Risk:</strong> {lockoutReasons.join(' ')} Increase signer weight
          or lower thresholds before submitting.
        </div>
      )}

      <div className="loom-signer-section">
        <h4>Thresholds (0–255)</h4>
        <div className="loom-threshold-grid">
          {thresholdFields.map(({ key, label }) => {
            const inputId = `${idPrefix}-${key}`;
            const errMsg = thresholdErrors[key];
            return (
              <div key={key} className="loom-signer-field">
                <label htmlFor={inputId}>{label}</label>
                <input
                  id={inputId}
                  type="number"
                  min={0}
                  max={255}
                  step={1}
                  className="loom-signer-input"
                  value={draftThresholds[key]}
                  onChange={(e) => handleThresholdChange(key, e.target.value)}
                  disabled={disabled || submitting}
                  aria-invalid={Boolean(errMsg)}
                />
                {errMsg && (
                  <p className="loom-signer-inline-error" role="alert">
                    {errMsg}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="loom-signer-section">
        <h4>Signers ({draftSigners.length})</h4>
        {draftSigners.length === 0 ? (
          <p className="loom-signer-empty">No additional signers configured.</p>
        ) : (
          <ul className="loom-signer-list">
            {draftSigners.map((signer, index) => {
              const weightErr = parsedSigners[index]?.weight === null;
              const weightInputId = `${idPrefix}-signer-weight-${index}`;
              return (
                <li key={signer.key} className="loom-signer-row">
                  <span className="loom-signer-key" title={signer.key}>
                    {truncateSignerKey(signer.key)}
                  </span>
                  <div className="loom-signer-row-controls">
                    <label htmlFor={weightInputId} className="loom-sr-only">
                      Weight for {truncateSignerKey(signer.key)}
                    </label>
                    <input
                      id={weightInputId}
                      type="number"
                      min={1}
                      max={255}
                      step={1}
                      aria-label={`Weight for ${signer.key}`}
                      className="loom-signer-input loom-signer-weight-input"
                      value={signer.weight}
                      onChange={(e) => handleSignerWeightChange(signer.key, e.target.value)}
                      disabled={disabled || submitting}
                      aria-invalid={weightErr}
                    />
                    <button
                      type="button"
                      className="loom-signer-btn loom-signer-btn--danger"
                      onClick={() => handleRemoveSigner(signer.key)}
                      disabled={disabled || submitting}
                      aria-label={`Remove signer ${signer.key}`}
                    >
                      Remove
                    </button>
                  </div>
                  {weightErr && (
                    <p className="loom-signer-inline-error" role="alert">
                      Signer weight must be an integer 1–255.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="loom-signer-section">
        <h4>Add Signer</h4>
        <div className="loom-signer-add-row">
          <div className="loom-signer-field">
            <label htmlFor={`${idPrefix}-new-key`}>Signer Public Key</label>
            <input
              id={`${idPrefix}-new-key`}
              type="text"
              className="loom-signer-input"
              placeholder="G..."
              value={newSignerKey}
              onChange={(e) => {
                setNewSignerKey(e.target.value);
                if (addError) setAddError(null);
              }}
              disabled={disabled || submitting}
              aria-invalid={Boolean(addError)}
            />
          </div>
          <div className="loom-signer-field">
            <label htmlFor={`${idPrefix}-new-weight`}>Weight</label>
            <input
              id={`${idPrefix}-new-weight`}
              type="number"
              min={1}
              max={255}
              step={1}
              className="loom-signer-input"
              value={newSignerWeight}
              onChange={(e) => {
                setNewSignerWeight(e.target.value);
                if (addError) setAddError(null);
              }}
              disabled={disabled || submitting}
            />
          </div>
          <button
            type="button"
            className="loom-signer-btn"
            onClick={handleAddSigner}
            disabled={disabled || submitting}
          >
            Add Signer
          </button>
        </div>
        {addError && (
          <p className="loom-signer-inline-error" role="alert">
            {addError}
          </p>
        )}
      </div>

      {submitError && (
        <div className="loom-signer-alert" role="alert">
          {submitError}
        </div>
      )}

      <div className="loom-signer-footer">
        <button
          type="submit"
          className="loom-signer-btn loom-signer-btn--primary"
          disabled={!canSubmit}
        >
          {submitting ? 'Saving...' : 'Save Signer Changes'}
        </button>
      </div>
    </form>
  );
}
