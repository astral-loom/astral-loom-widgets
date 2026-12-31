import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keypair } from '@stellar/stellar-sdk';
import './KeypairGeneratorWidget.css';

export type KeypairNetwork = 'testnet' | 'futurenet';

export interface KeypairGeneratorKeys {
  publicKey: string;
  secretKey: string;
  /** True once Friendbot has funded the account. */
  funded: boolean;
}

export interface KeypairGeneratorWidgetProps {
  /** Test network used for Friendbot funding (default `testnet`). Mainnet is not supported. */
  network?: KeypairNetwork;
  /** Called when a keypair is generated (`funded: false`) and again once it is funded. */
  onAccountReady?: (keys: KeypairGeneratorKeys) => void;
  /** Offer a toggle to reveal the secret key (default true). When false it stays masked. */
  showSecretToggle?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

const FRIENDBOT_URLS: Record<KeypairNetwork, string> = {
  testnet: 'https://friendbot.stellar.org',
  futurenet: 'https://friendbot-futurenet.stellar.org',
};

const NETWORK_LABELS: Record<KeypairNetwork, string> = {
  testnet: 'Testnet',
  futurenet: 'Futurenet',
};

const SECRET_MASK = '\u2022'.repeat(56);

type FundingState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success' }
  | { status: 'error'; message: string };

interface GeneratedPair {
  publicKey: string;
  secretKey: string;
}

async function describeFailure(response: Response, label: string): Promise<string> {
  let detail: string;
  try {
    detail = JSON.stringify(await response.json());
  } catch {
    detail = '';
  }
  if (detail.includes('op_already_exists')) {
    return `This account is already funded on ${label}.`;
  }
  if (response.status === 429) {
    return 'Friendbot is rate limiting requests. Wait a moment and try again.';
  }
  if (response.status >= 500) {
    return `${label} Friendbot is unavailable right now. Try again later.`;
  }
  return `Friendbot could not fund this account (HTTP ${response.status}).`;
}

function statusMessage(funding: FundingState, label: string): string {
  if (funding.status === 'loading') return 'Funding account with Friendbot...';
  if (funding.status === 'success') return `Account funded on ${label}.`;
  return '';
}

function fundButtonLabel(funded: boolean, funding: FundingState, label: string): string {
  if (funded) return 'Account funded';
  if (funding.status === 'loading') return 'Funding...';
  return `Fund with ${label} Friendbot`;
}

/**
 * Developer-mode keypair generator for Testnet and Futurenet. The secret key is masked
 * until the user asks to see it, and Friendbot funding is one click.
 */
export function KeypairGeneratorWidget({
  network = 'testnet',
  onAccountReady,
  showSecretToggle = true,
  className = '',
}: KeypairGeneratorWidgetProps): React.ReactElement {
  const supported = network === 'testnet' || network === 'futurenet';
  const [pair, setPair] = useState<GeneratedPair | null>(null);
  const [funded, setFunded] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [funding, setFunding] = useState<FundingState>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  const onReadyRef = useRef(onAccountReady);

  useEffect(() => {
    onReadyRef.current = onAccountReady;
  }, [onAccountReady]);

  const generate = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    const keypair = Keypair.random();
    setPair({ publicKey: keypair.publicKey(), secretKey: keypair.secret() });
    setFunded(false);
    setRevealed(false);
    setFunding({ status: 'idle' });
  }, []);

  useEffect(() => {
    if (supported) generate();
    return () => {
      abortRef.current?.abort();
    };
  }, [supported, generate]);

  useEffect(() => {
    if (pair) {
      onReadyRef.current?.({ publicKey: pair.publicKey, secretKey: pair.secretKey, funded });
    }
  }, [pair, funded]);

  const fund = useCallback(async () => {
    if (!pair || !supported) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFunding({ status: 'loading' });
    try {
      const url = `${FRIENDBOT_URLS[network]}/?addr=${encodeURIComponent(pair.publicKey)}`;
      const response = await fetch(url, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.ok) {
        setFunded(true);
        setFunding({ status: 'success' });
        return;
      }
      const message = await describeFailure(response, NETWORK_LABELS[network]);
      if (controller.signal.aborted) return;
      setFunding({ status: 'error', message });
    } catch {
      if (controller.signal.aborted) return;
      setFunding({
        status: 'error',
        message: 'Could not reach Friendbot. Check your connection and try again.',
      });
    }
  }, [network, pair, supported]);

  if (!supported) {
    return (
      <div className={`loom-keypair loom-keypair--error ${className}`.trim()} role="alert">
        <p className="loom-keypair-message loom-keypair-message--error">
          KeypairGeneratorWidget only supports Testnet and Futurenet. &quot;{String(network)}&quot;
          is not allowed.
        </p>
      </div>
    );
  }

  const label = NETWORK_LABELS[network];
  const showSecret = showSecretToggle && revealed && pair !== null;

  return (
    <section
      className={`loom-keypair ${className}`.trim()}
      aria-label={`${label} keypair generator`}
      data-network={network}
    >
      <p className="loom-keypair-banner">
        {label} only. Keys generated here are for testing and must never hold real funds.
      </p>
      <dl className="loom-keypair-fields">
        <div className="loom-keypair-field">
          <dt>Public key</dt>
          <dd>
            <code className="loom-keypair-value">{pair?.publicKey ?? ''}</code>
          </dd>
        </div>
        <div className="loom-keypair-field">
          <dt>Secret key</dt>
          <dd>
            {showSecret && pair ? (
              <code className="loom-keypair-value">{pair.secretKey}</code>
            ) : (
              <code className="loom-keypair-value">
                <span aria-hidden="true">{SECRET_MASK}</span>
                <span className="loom-keypair-sr">Secret key hidden</span>
              </code>
            )}
            {showSecretToggle ? (
              <button
                type="button"
                className="loom-keypair-button loom-keypair-button--ghost"
                aria-pressed={revealed}
                disabled={!pair}
                onClick={() => setRevealed((value) => !value)}
              >
                Show secret key
              </button>
            ) : null}
          </dd>
        </div>
      </dl>
      {showSecret ? (
        <p className="loom-keypair-warning" role="alert">
          Warning: anyone who sees this secret key controls the account. Do not share it or paste it
          anywhere you do not trust.
        </p>
      ) : null}
      <div className="loom-keypair-actions">
        <button
          type="button"
          className="loom-keypair-button"
          disabled={!pair || funded || funding.status === 'loading'}
          onClick={() => void fund()}
        >
          {fundButtonLabel(funded, funding, label)}
        </button>
        <button
          type="button"
          className="loom-keypair-button loom-keypair-button--ghost"
          onClick={generate}
        >
          Generate new keypair
        </button>
      </div>
      <p className="loom-keypair-message" role="status" aria-live="polite">
        {statusMessage(funding, label)}
      </p>
      {funding.status === 'error' ? (
        <p className="loom-keypair-message loom-keypair-message--error" role="alert">
          {funding.message}
        </p>
      ) : null}
    </section>
  );
}
