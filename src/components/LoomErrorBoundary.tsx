import React from 'react';
import './LoomErrorBoundary.css';

export interface LoomErrorBoundaryProps {
  /** Widgets to protect. A render error in any descendant is caught here. */
  children?: React.ReactNode;
  /** Custom fallback: a node, or a render function receiving the error and a `reset` callback. */
  fallback?: React.ReactNode | ((error: Error, reset: () => void) => React.ReactNode);
  /** Called once per caught error, e.g. to forward it to an error-reporting service. */
  onError?: (error: Error, info: React.ErrorInfo) => void;
  /** When any value changes (compared with `Object.is`) while in the error state, the boundary resets. */
  resetKeys?: unknown[];
  /** Optional extra CSS class for the default fallback card */
  className?: string;
}

interface LoomErrorBoundaryState {
  error: Error | null;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

function keysChanged(prev: unknown[] = [], next: unknown[] = []): boolean {
  return prev.length !== next.length || prev.some((key, i) => !Object.is(key, next[i]));
}

export class LoomErrorBoundary extends React.Component<
  LoomErrorBoundaryProps,
  LoomErrorBoundaryState
> {
  state: LoomErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): LoomErrorBoundaryState {
    return { error: toError(error) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.props.onError?.(toError(error), info);
  }

  componentDidUpdate(prevProps: LoomErrorBoundaryProps, prevState: LoomErrorBoundaryState): void {
    // Only auto-reset if the error was already showing before this update, so that a key change
    // in the same render that threw does not immediately swallow the error.
    if (
      this.state.error !== null &&
      prevState.error !== null &&
      keysChanged(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.reset();
    }
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;

    const { fallback, className = '' } = this.props;
    if (typeof fallback === 'function') return fallback(error, this.reset);
    if (fallback !== undefined) return fallback;

    return (
      <div className={`loom-error-boundary ${className}`.trim()} role="alert">
        <h3 className="loom-error-boundary-title">Something went wrong</h3>
        <p className="loom-error-boundary-message">{error.message}</p>
        <button type="button" className="loom-error-boundary-btn" onClick={this.reset}>
          Try Again
        </button>
      </div>
    );
  }
}
