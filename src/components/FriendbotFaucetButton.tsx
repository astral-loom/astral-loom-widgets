import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import type { NetworkName } from '../network';
import './FriendbotFaucetButton.css';

/** Networks that run a Friendbot faucet. Mainnet is deliberately excluded. */
export type FriendbotNetwork = Exclude<NetworkName, 'mainnet'>;

/** Public Friendbot endpoints for each supported test network. */
export const FRIENDBOT_URLS: Readonly<Record<FriendbotNetwork, string>> = {
  testnet: 'https://friendbot.stellar.org',
  futurenet: 'https://friendbot-futurenet.stellar.org',
};

/** Default time (ms) the button stays disabled after a Friendbot response. */
export const DEFAULT_FRIENDBOT_COOLDOWN_MS = 30_000;

export interface FriendbotFaucetButtonProps {
  /** Account to fund. Must be a valid `G...` Ed25519 public key. */
  publicKey: string;
  /** Test network to fund on (default: `testnet`). Mainnet has no Friendbot and is rejected. */
  network?: FriendbotNetwork;
  /** Called with the funded public key after Friendbot succeeds. */
  onFunded?: (publicKey: string) => void;
  /** Called with a friendly error message when funding fails (including "already funded"). */
  onError?: (err: string) => void;
  /** How long (ms) the button stays disabled after a Friendbot response (default: 30000). */
  cooldownMs?: number;
  /** Button text (default: `Fund with Friendbot`). */
  label?: string;
  /** Optional extra CSS class */
  className?: string;
}

type FaucetStatus = 'idle' | 'loading' | 'success' | 'already-funded' | 'error';

interface FriendbotProblem {
  title?: unknown;
  detail?: unknown;
  extras?: { result_codes?: { operations?: unknown } };
}

/** Error carrying a message that is safe to show to end users. */
class FriendbotError extends Error {
  constructor(
    message: string,
    readonly alreadyFunded = false,
  ) {
    super(message);
  }
}

function isFriendbotNetwork(network: string): network is FriendbotNetwork {
  return Object.prototype.hasOwnProperty.call(FRIENDBOT_URLS, network);
}

function networkLabel(network: FriendbotNetwork): string {
  return network === 'testnet' ? 'Testnet' : 'Futurenet';
}

async function readProblem(response: Response): Promise<FriendbotProblem | null> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === 'object' ? (body as FriendbotProblem) : null;
  } catch {
    return null;
  }
}

function isAlreadyFunded(problem: FriendbotProblem | null): boolean {
  if (!problem) return false;
  const detail = typeof problem.detail === 'string' ? problem.detail : '';
  if (/createAccountAlreadyExist|already (exists|funded)/i.test(detail)) return true;
  const operations = problem.extras?.result_codes?.operations;
  return Array.isArray(operations) && operations.includes('op_already_exists');
}

/**
 * Converts a non-OK Friendbot response into a user-facing message. Raw XDR
 * result strings in `detail` are never shown.
 */
async function toFriendbotError(
  response: Response,
  network: FriendbotNetwork,
): Promise<FriendbotError> {
  const problem = await readProblem(response);
  if (isAlreadyFunded(problem)) {
    return new FriendbotError(`This account is already funded on ${networkLabel(network)}.`, true);
  }
  if (response.status === 429) {
    return new FriendbotError('Friendbot is rate limiting requests. Please wait and try again.');
  }
  if (response.status >= 500) {
    return new FriendbotError(
      `${networkLabel(network)} Friendbot is unavailable right now. Please try again later.`,
    );
  }
  const title = typeof problem?.title === 'string' && problem.title ? ` (${problem.title})` : '';
  return new FriendbotError(`Friendbot could not fund this account${title}.`);
}

/**
 * Drop-in button that funds a Testnet or Futurenet account through Friendbot,
 * with loading, success, already-funded and error feedback plus a cooldown.
 */
export function FriendbotFaucetButton({
  publicKey,
  network = 'testnet',
  onFunded,
  onError,
  cooldownMs = DEFAULT_FRIENDBOT_COOLDOWN_MS,
  label = 'Fund with Friendbot',
  className = '',
}: FriendbotFaucetButtonProps): React.ReactElement {
  const [status, setStatus] = useState<FaucetStatus>('idle');
  const [message, setMessage] = useState<string>('');
  const [cooldownLeftMs, setCooldownLeftMs] = useState<number>(0);

  const controllerRef = useRef<AbortController | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callbacksRef = useRef({ onFunded, onError });
  callbacksRef.current = { onFunded, onError };

  const hintId = useId();
  const supportedNetwork = isFriendbotNetwork(network);
  const validKey = StrKey.isValidEd25519PublicKey(publicKey);
  const loading = status === 'loading';
  const coolingDown = cooldownLeftMs > 0;

  const clearCooldown = useCallback(() => {
    if (cooldownTimerRef.current !== null) {
      clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  const startCooldown = useCallback(() => {
    clearCooldown();
    const duration = Math.max(0, cooldownMs);
    if (duration === 0) return;
    const endsAt = Date.now() + duration;
    setCooldownLeftMs(duration);
    cooldownTimerRef.current = setInterval(() => {
      const left = Math.max(0, endsAt - Date.now());
      setCooldownLeftMs(left);
      if (left === 0) clearCooldown();
    }, 1000);
  }, [clearCooldown, cooldownMs]);

  // Abort any in-flight request and reset feedback when the target changes.
  useEffect(() => {
    setStatus('idle');
    setMessage('');
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [publicKey, network]);

  // Clear the cooldown timer on unmount.
  useEffect(() => clearCooldown, [clearCooldown]);

  const handleClick = useCallback(async () => {
    if (!supportedNetwork || !validKey || loading || coolingDown) return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const { signal } = controller;

    setStatus('loading');
    setMessage(`Requesting ${networkLabel(network)} funds…`);

    try {
      const url = `${FRIENDBOT_URLS[network]}/?addr=${encodeURIComponent(publicKey)}`;
      const response = await fetch(url, { signal });
      if (!response.ok) {
        throw await toFriendbotError(response, network);
      }
      if (signal.aborted) return;
      setStatus('success');
      setMessage(`Account funded on ${networkLabel(network)}.`);
      startCooldown();
      callbacksRef.current.onFunded?.(publicKey);
    } catch (err: unknown) {
      if (signal.aborted) return;
      const friendly =
        err instanceof FriendbotError
          ? err
          : new FriendbotError('Could not reach Friendbot. Check your connection and try again.');
      setStatus(friendly.alreadyFunded ? 'already-funded' : 'error');
      setMessage(friendly.message);
      if (err instanceof FriendbotError) startCooldown();
      callbacksRef.current.onError?.(friendly.message);
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [coolingDown, loading, network, publicKey, startCooldown, supportedNetwork, validKey]);

  let hint = '';
  if (!supportedNetwork) {
    hint = 'Friendbot is only available on Testnet and Futurenet.';
  } else if (!validKey) {
    hint = 'Enter a valid Stellar public key (56 characters starting with G) to request funds.';
  }

  const disabled = Boolean(hint) || loading || coolingDown;
  const cooldownSeconds = Math.ceil(cooldownLeftMs / 1000);
  const isError = status === 'error';

  return (
    <div
      className={`loom-friendbot ${className}`.trim()}
      data-status={status}
      data-network={supportedNetwork ? network : undefined}
    >
      <button
        type="button"
        className="loom-friendbot-button"
        onClick={() => void handleClick()}
        disabled={disabled}
        aria-busy={loading}
        aria-describedby={hint ? hintId : undefined}
      >
        {loading ? 'Funding…' : label}
      </button>

      {hint && (
        <p id={hintId} className="loom-friendbot-hint">
          {hint}
        </p>
      )}

      <p
        className={`loom-friendbot-message loom-friendbot-message--${status}`}
        role="status"
        aria-live="polite"
      >
        {!isError && message}
        {coolingDown && (
          <span className="loom-friendbot-cooldown">
            {message && !isError ? ' ' : ''}You can request again in {cooldownSeconds}s.
          </span>
        )}
      </p>

      {isError && (
        <p className="loom-friendbot-message loom-friendbot-message--error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
