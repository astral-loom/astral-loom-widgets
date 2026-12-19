import React from 'react';
import { NetworkName } from '../network';
import { truncateKey } from '../primitives';
import './SorobanTxStepper.css';

export type SorobanTxPhase =
  'idle' | 'building' | 'simulating' | 'signing' | 'submitting' | 'polling' | 'confirmed' | 'error';

export type SorobanTxFailedPhase = Exclude<SorobanTxPhase, 'idle' | 'confirmed' | 'error'>;

export interface SorobanTxStepperProps {
  /** Current asynchronous phase of the Soroban transaction */
  phase: SorobanTxPhase;
  /** The phase that failed when `phase` is `'error'` */
  failedPhase?: SorobanTxFailedPhase;
  /** Human-readable error message displayed when `phase` is `'error'` */
  errorMessage?: string;
  /** Transaction hash displayed and linked to Stellar Expert on confirmation */
  txHash?: string;
  /** Ledger sequence number where the transaction was confirmed */
  ledger?: number;
  /** Stellar network used to build the Stellar Expert receipt link */
  network?: NetworkName;
  /** Callback invoked when the user clicks the Retry button in the error state */
  onRetry?: () => void;
  /** Layout orientation of the stepper */
  orientation?: 'horizontal' | 'vertical';
  /** Optional extra CSS class */
  className?: string;
}

type StepStatus = 'pending' | 'active' | 'completed' | 'error';

interface StepDefinition {
  id: SorobanTxFailedPhase;
  label: string;
}

const STEPS: readonly StepDefinition[] = [
  { id: 'building', label: 'Build' },
  { id: 'simulating', label: 'Simulate' },
  { id: 'signing', label: 'Sign' },
  { id: 'submitting', label: 'Submit' },
  { id: 'polling', label: 'Confirmed' },
];

const PHASE_TO_INDEX: Record<SorobanTxFailedPhase, number> = {
  building: 0,
  simulating: 1,
  signing: 2,
  submitting: 3,
  polling: 4,
};

const STELLAR_EXPERT_NETWORK: Record<NetworkName, string> = {
  mainnet: 'public',
  testnet: 'testnet',
  futurenet: 'futurenet',
};

export function getStellarExpertTxUrl(txHash: string, network: NetworkName = 'testnet'): string {
  const segment = STELLAR_EXPERT_NETWORK[network];
  return `https://stellar.expert/explorer/${segment}/tx/${encodeURIComponent(txHash)}`;
}

function getStepStatus(
  stepIndex: number,
  phase: SorobanTxPhase,
  failedPhase?: SorobanTxFailedPhase,
): StepStatus {
  if (phase === 'idle') {
    return 'pending';
  }
  if (phase === 'confirmed') {
    return 'completed';
  }
  if (phase === 'error') {
    if (!failedPhase) {
      return 'pending';
    }
    const failedIndex = PHASE_TO_INDEX[failedPhase];
    if (stepIndex < failedIndex) return 'completed';
    if (stepIndex === failedIndex) return 'error';
    return 'pending';
  }

  const activeIndex = PHASE_TO_INDEX[phase];
  if (stepIndex < activeIndex) return 'completed';
  if (stepIndex === activeIndex) return 'active';
  return 'pending';
}

function getLiveAnnouncement(
  phase: SorobanTxPhase,
  failedPhase?: SorobanTxFailedPhase,
  errorMessage?: string,
  ledger?: number,
): string {
  switch (phase) {
    case 'idle':
      return '';
    case 'building':
      return 'Building transaction';
    case 'simulating':
      return 'Simulating transaction';
    case 'signing':
      return 'Waiting for wallet signature';
    case 'submitting':
      return 'Submitting transaction to network';
    case 'polling':
      return 'Confirming transaction on ledger';
    case 'confirmed':
      return ledger !== undefined
        ? `Transaction confirmed in ledger ${ledger}`
        : 'Transaction confirmed';
    case 'error': {
      const stepLabel = failedPhase ? STEPS[PHASE_TO_INDEX[failedPhase]]?.label : undefined;
      const prefix = stepLabel ? `Transaction failed at ${stepLabel}` : 'Transaction failed';
      return errorMessage ? `${prefix}: ${errorMessage}` : prefix;
    }
  }
}

const CheckIcon: React.FC = () => (
  <svg
    className="loom-tx-icon"
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M3.5 8.5L6.5 11.5L12.5 4.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SpinnerIcon: React.FC = () => (
  <svg
    className="loom-tx-icon loom-tx-spinner"
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
    <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const ErrorIcon: React.FC = () => (
  <svg
    className="loom-tx-icon"
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

export function SorobanTxStepper({
  phase,
  failedPhase,
  errorMessage,
  txHash,
  ledger,
  network = 'testnet',
  onRetry,
  orientation = 'horizontal',
  className = '',
}: SorobanTxStepperProps): React.ReactElement {
  const announcement = getLiveAnnouncement(phase, failedPhase, errorMessage, ledger);
  const receiptUrl = txHash ? getStellarExpertTxUrl(txHash, network) : undefined;

  return (
    <div
      className={`loom-tx-stepper loom-tx-stepper-${orientation} ${className}`.trim()}
      role="region"
      aria-label="Transaction progress"
    >
      <div className="loom-tx-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <ol className="loom-tx-stepper-list">
        {STEPS.map((step, index) => {
          const status = getStepStatus(index, phase, failedPhase);
          const isCurrent = status === 'active' || status === 'error';

          return (
            <li
              key={step.id}
              className={`loom-tx-step loom-tx-step-${status}`}
              aria-current={isCurrent ? 'step' : undefined}
              data-step-status={status}
            >
              <div className="loom-tx-step-header">
                <span className="loom-tx-step-indicator">
                  {status === 'completed' ? (
                    <CheckIcon />
                  ) : status === 'active' ? (
                    <SpinnerIcon />
                  ) : status === 'error' ? (
                    <ErrorIcon />
                  ) : (
                    <span className="loom-tx-step-number" aria-hidden="true">
                      {index + 1}
                    </span>
                  )}
                </span>
                {index < STEPS.length - 1 && (
                  <span
                    className={`loom-tx-step-connector ${
                      status === 'completed' ? 'loom-tx-step-connector-completed' : ''
                    }`.trim()}
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="loom-tx-step-label">{step.label}</span>
            </li>
          );
        })}
      </ol>

      {phase === 'error' && (
        <div className="loom-tx-footer loom-tx-footer-error" role="alert">
          <div className="loom-tx-footer-content">
            <span className="loom-tx-error-text">{errorMessage ?? 'Transaction failed.'}</span>
          </div>
          {onRetry && (
            <button type="button" className="loom-tx-retry-btn" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      )}

      {phase === 'confirmed' && (txHash || ledger !== undefined) && (
        <div className="loom-tx-footer loom-tx-footer-confirmed">
          <div className="loom-tx-footer-content">
            {ledger !== undefined && (
              <span className="loom-tx-ledger">Ledger #{ledger.toLocaleString('en-US')}</span>
            )}
            {txHash && (
              <span className="loom-tx-hash" title={txHash}>
                {truncateKey(txHash, 6, 6)}
              </span>
            )}
          </div>
          {receiptUrl && (
            <a
              className="loom-tx-receipt-link"
              href={receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on Stellar Expert
            </a>
          )}
        </div>
      )}
    </div>
  );
}
