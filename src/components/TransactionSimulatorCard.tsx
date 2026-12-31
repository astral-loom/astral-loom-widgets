import React, { useEffect, useId, useRef, useState } from 'react';
import { TransactionBuilder, rpc, type xdr } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, type NetworkName } from '../network';
import { StatusBadge } from '../primitives';
import { ScValTreeViewer, formatScValSummary } from './ScValTreeViewer';
import { SorobanAuthTree } from './SorobanAuthTree';
import { SorobanRestoreBanner, formatStroopsToXlm } from './SorobanRestoreBanner';
import './TransactionSimulatorCard.css';

export interface TransactionSimulatorCardProps {
  /** Target Stellar network (`testnet`, `mainnet`, or `futurenet`). */
  network: NetworkName;
  /** Optional custom Soroban RPC URL overriding the network preset. */
  rpcUrl?: string;
  /** Optional initial base64 TransactionEnvelope XDR string. */
  initialXdr?: string;
  /** Callback fired when simulation succeeds (`isSimulationSuccess`). */
  onSimulationSuccess?: (sim: rpc.Api.SimulateTransactionSuccessResponse) => void;
  /** Optional injected Soroban RPC server instance (useful for testing or custom clients). */
  rpcServer?: Pick<rpc.Server, 'simulateTransaction'>;
  /** Optional extra CSS class. */
  className?: string;
}

type SimulationViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'validation-error'; message: string }
  | { status: 'rpc-error'; message: string }
  | { status: 'sim-error'; response: rpc.Api.SimulateTransactionErrorResponse }
  | { status: 'sim-restore'; response: rpc.Api.SimulateTransactionRestoreResponse }
  | { status: 'sim-success'; response: rpc.Api.SimulateTransactionSuccessResponse };

interface FootprintShape {
  readOnly?: unknown[] | (() => unknown[]);
  readWrite?: unknown[] | (() => unknown[]);
}

interface ResourcesShape {
  footprint?: FootprintShape | (() => FootprintShape);
}

function extractArchivedKeysCount(
  sim: rpc.Api.SimulateTransactionRestoreResponse,
): number | undefined {
  try {
    const built = sim.restorePreamble.transactionData.build() as unknown as {
      resources?: ResourcesShape | (() => ResourcesShape);
    };
    const res = typeof built.resources === 'function' ? built.resources() : built.resources;
    const rawFp = res?.footprint;
    const fp = typeof rawFp === 'function' ? rawFp() : rawFp;
    if (!fp) return undefined;
    const ro = typeof fp.readOnly === 'function' ? fp.readOnly() : fp.readOnly;
    const rw = typeof fp.readWrite === 'function' ? fp.readWrite() : fp.readWrite;
    const total = (Array.isArray(ro) ? ro.length : 0) + (Array.isArray(rw) ? rw.length : 0);
    return total > 0 ? total : undefined;
  } catch {
    return undefined;
  }
}

function formatDiagnosticEvent(event: xdr.DiagnosticEvent, index: number): string {
  try {
    const contractEvent = event.event;
    const body = contractEvent.body;
    if (body.type === 'v0') {
      const topics = body.v0.topics.map((t) => formatScValSummary(t)).join(', ');
      const data = formatScValSummary(body.v0.data);
      return `#${index + 1} [${topics}] => ${data}`;
    }
    return `#${index + 1} ${String(contractEvent.type)}`;
  } catch {
    try {
      return `#${index + 1} ${event.toXDR('base64')}`;
    } catch {
      return `#${index + 1} Diagnostic event`;
    }
  }
}

/**
 * Paste-any-XDR preflight simulator card for Stellar & Soroban transactions.
 * Validates base64 `TransactionEnvelope` XDR locally before submitting to
 * `rpc.Server.simulateTransaction()`, and renders distinct accessible panels
 * for `isSimulationSuccess`, `isSimulationRestore`, and `isSimulationError`.
 */
export function TransactionSimulatorCard({
  network,
  rpcUrl,
  initialXdr = '',
  onSimulationSuccess,
  rpcServer,
  className = '',
}: TransactionSimulatorCardProps): React.ReactElement {
  const inputId = useId();
  const [xdrInput, setXdrInput] = useState(initialXdr);
  const [view, setView] = useState<SimulationViewState>({ status: 'idle' });

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const onSuccessRef = useRef(onSimulationSuccess);
  onSuccessRef.current = onSimulationSuccess;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleSimulate = async () => {
    const trimmed = xdrInput.trim();
    if (!trimmed) {
      setView({
        status: 'validation-error',
        message: 'Please paste a base64-encoded TransactionEnvelope XDR string before simulating.',
      });
      return;
    }

    const preset = NETWORK_PRESETS[network];
    let parsedTx: ReturnType<typeof TransactionBuilder.fromXDR>;
    try {
      parsedTx = TransactionBuilder.fromXDR(trimmed, preset.networkPassphrase);
    } catch (err: unknown) {
      const detail = err instanceof Error && err.message ? err.message : 'Invalid XDR format.';
      setView({
        status: 'validation-error',
        message: `Malformed TransactionEnvelope XDR: ${detail}`,
      });
      return;
    }

    const reqId = ++requestIdRef.current;
    setView({ status: 'loading' });

    try {
      const server = rpcServer ?? new rpc.Server(rpcUrl ?? preset.rpcUrl);
      const sim = await server.simulateTransaction(parsedTx);

      if (!mountedRef.current || requestIdRef.current !== reqId) {
        return;
      }

      if (rpc.Api.isSimulationError(sim)) {
        setView({ status: 'sim-error', response: sim });
      } else if (rpc.Api.isSimulationRestore(sim)) {
        setView({ status: 'sim-restore', response: sim });
      } else if (rpc.Api.isSimulationSuccess(sim)) {
        setView({ status: 'sim-success', response: sim });
        onSuccessRef.current?.(sim);
      } else {
        setView({
          status: 'rpc-error',
          message: 'Received an unrecognized simulation response from Soroban RPC.',
        });
      }
    } catch (err: unknown) {
      if (!mountedRef.current || requestIdRef.current !== reqId) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Simulation request failed unexpectedly.';
      setView({ status: 'rpc-error', message });
    }
  };

  const handleClear = () => {
    requestIdRef.current += 1;
    setXdrInput('');
    setView({ status: 'idle' });
  };

  const isLoading = view.status === 'loading';

  return (
    <section className={`loom-tx-simulator ${className}`.trim()} aria-label="Transaction Simulator">
      <div className="loom-tx-simulator-header">
        <h3 className="loom-tx-simulator-title">Transaction Simulator</h3>
        <StatusBadge variant="accent">{network}</StatusBadge>
      </div>

      <div className="loom-tx-simulator-field">
        <label htmlFor={inputId} className="loom-tx-simulator-label">
          Transaction Envelope XDR (base64)
        </label>
        <textarea
          id={inputId}
          className="loom-tx-simulator-textarea"
          rows={4}
          value={xdrInput}
          onChange={(e) => setXdrInput(e.target.value)}
          placeholder="AAAAAgAAA..."
          spellCheck={false}
          aria-invalid={view.status === 'validation-error'}
        />
      </div>

      <div className="loom-tx-simulator-actions">
        <button
          type="button"
          className="loom-tx-simulator-btn loom-tx-simulator-btn--primary"
          onClick={() => void handleSimulate()}
          disabled={isLoading}
          aria-busy={isLoading}
        >
          {isLoading ? 'Simulating…' : 'Simulate Transaction'}
        </button>
        <button
          type="button"
          className="loom-tx-simulator-btn loom-tx-simulator-btn--secondary"
          onClick={handleClear}
          disabled={isLoading && !xdrInput}
        >
          Clear
        </button>
      </div>

      {view.status === 'validation-error' && (
        <div
          role="alert"
          className="loom-tx-simulator-panel loom-tx-simulator-panel--error"
          data-simulation-state="validation-error"
        >
          <strong className="loom-tx-simulator-panel-title">Invalid XDR</strong>
          <p className="loom-tx-simulator-panel-text">{view.message}</p>
        </div>
      )}

      {view.status === 'rpc-error' && (
        <div
          role="alert"
          className="loom-tx-simulator-panel loom-tx-simulator-panel--error"
          data-simulation-state="rpc-error"
        >
          <strong className="loom-tx-simulator-panel-title">RPC Request Error</strong>
          <p className="loom-tx-simulator-panel-text">{view.message}</p>
        </div>
      )}

      {view.status === 'sim-error' && (
        <div
          role="alert"
          className="loom-tx-simulator-panel loom-tx-simulator-panel--error"
          data-simulation-state="error"
        >
          <strong className="loom-tx-simulator-panel-title">Simulation Failed</strong>
          <pre className="loom-tx-simulator-error-pre">{view.response.error}</pre>
        </div>
      )}

      {view.status === 'sim-restore' &&
        (() => {
          const archivedKeysCount = extractArchivedKeysCount(view.response);
          return (
            <div data-simulation-state="restore">
              <SorobanRestoreBanner
                minResourceFee={view.response.restorePreamble.minResourceFee}
                {...(archivedKeysCount !== undefined ? { archivedKeysCount } : {})}
              />
            </div>
          );
        })()}

      {view.status === 'sim-success' && (
        <div
          role="status"
          aria-live="polite"
          className="loom-tx-simulator-panel loom-tx-simulator-panel--success"
          data-simulation-state="success"
        >
          <div className="loom-tx-simulator-success-header">
            <strong className="loom-tx-simulator-panel-title">Simulation Succeeded</strong>
            <StatusBadge variant="success">Preflight OK</StatusBadge>
          </div>

          <div className="loom-tx-simulator-metric">
            <span className="loom-tx-simulator-metric-label">Min Resource Fee</span>
            <span className="loom-tx-simulator-metric-value">
              {formatStroopsToXlm(view.response.minResourceFee)} XLM ({view.response.minResourceFee}{' '}
              stroops)
            </span>
          </div>

          <div className="loom-tx-simulator-section">
            <span className="loom-tx-simulator-section-label">Return Value</span>
            {view.response.result?.retval ? (
              <ScValTreeViewer value={view.response.result.retval} defaultExpandDepth={2} />
            ) : (
              <span className="loom-tx-simulator-muted">No return value (void)</span>
            )}
          </div>

          {view.response.result?.auth && view.response.result.auth.length > 0 && (
            <div className="loom-tx-simulator-section">
              <span className="loom-tx-simulator-section-label">Authorization Entries</span>
              <SorobanAuthTree entries={view.response.result.auth} network={network} />
            </div>
          )}

          {view.response.events && view.response.events.length > 0 && (
            <div className="loom-tx-simulator-section">
              <span className="loom-tx-simulator-section-label">
                Diagnostic Events ({view.response.events.length})
              </span>
              <ul className="loom-tx-simulator-events">
                {view.response.events.map((ev, idx) => (
                  <li key={`diag-event-${idx}`} className="loom-tx-simulator-event-item">
                    {formatDiagnosticEvent(ev, idx)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
