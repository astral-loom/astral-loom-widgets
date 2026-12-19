import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type { NetworkName } from '../network';
import './TransactionToast.css';

type PendingToast = {
  id: string;
  status: 'pending';
  title: string;
  hash?: string;
  network: NetworkName;
};

type SuccessToast = {
  id: string;
  status: 'success';
  title: string;
  hash?: string;
  network: NetworkName;
};

type ErrorToast = {
  id: string;
  status: 'error';
  title: string;
  message: string;
};

type TransactionToast = PendingToast | SuccessToast | ErrorToast;

export type TransactionToastInput = {
  id?: string;
  title: string;
  hash?: string;
  network: NetworkName;
};

export type TransactionToastErrorInput = {
  id?: string;
  title: string;
  message: string;
};

export interface TransactionToastContextValue {
  notifyPending: (input: TransactionToastInput) => string;
  notifySuccess: (input: TransactionToastInput) => string;
  notifyError: (input: TransactionToastErrorInput) => string;
  dismiss: (id: string) => void;
}

interface TransactionToastProviderProps {
  children: ReactNode;
}

interface ToastTimer {
  timeout: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

const TransactionToastContext = createContext<TransactionToastContextValue | null>(null);
const SUCCESS_DISMISS_DELAY = 5000;
const ERROR_DISMISS_DELAY = 7000;

function upsertToast(toasts: TransactionToast[], toast: TransactionToast): TransactionToast[] {
  const index = toasts.findIndex((item) => item.id === toast.id);
  if (index === -1) return [...toasts, toast];
  return toasts.map((item) => (item.id === toast.id ? toast : item));
}

function explorerUrl(hash: string, network: NetworkName): string {
  return `https://stellar.expert/explorer/${network}/tx/${encodeURIComponent(hash)}`;
}

export function TransactionToastProvider({
  children,
}: TransactionToastProviderProps): React.ReactElement {
  const [toasts, setToasts] = useState<TransactionToast[]>([]);
  const idCounter = useRef(0);
  const timers = useRef(new Map<string, ToastTimer>());
  const pausedIds = useRef(new Set<string>());

  const clearTimer = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer?.timeout !== null && timer?.timeout !== undefined) {
      clearTimeout(timer.timeout);
    }
    timers.current.delete(id);
  }, []);

  const scheduleDismiss = useCallback((id: string, delay: number) => {
    const previous = timers.current.get(id);
    if (previous?.timeout !== null && previous?.timeout !== undefined) {
      clearTimeout(previous.timeout);
    }
    const timer: ToastTimer = { timeout: null, remaining: delay, startedAt: Date.now() };
    if (!pausedIds.current.has(id)) {
      timer.timeout = setTimeout(() => {
        timers.current.delete(id);
        pausedIds.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, delay);
    }
    timers.current.set(id, timer);
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      pausedIds.current.delete(id);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const notifyPending = useCallback(
    ({ id, title, hash, network }: TransactionToastInput) => {
      const toastId = id ?? `loom-transaction-${++idCounter.current}`;
      clearTimer(toastId);
      const toast: PendingToast = { id: toastId, status: 'pending', title, network };
      if (hash !== undefined) toast.hash = hash;
      setToasts((current) => upsertToast(current, toast));
      return toastId;
    },
    [clearTimer],
  );

  const notifySuccess = useCallback(
    ({ id, title, hash, network }: TransactionToastInput) => {
      const toastId = id ?? `loom-transaction-${++idCounter.current}`;
      const toast: SuccessToast = { id: toastId, status: 'success', title, network };
      if (hash !== undefined) toast.hash = hash;
      setToasts((current) => upsertToast(current, toast));
      scheduleDismiss(toastId, SUCCESS_DISMISS_DELAY);
      return toastId;
    },
    [scheduleDismiss],
  );

  const notifyError = useCallback(
    ({ id, title, message }: TransactionToastErrorInput) => {
      const toastId = id ?? `loom-transaction-${++idCounter.current}`;
      setToasts((current) =>
        upsertToast(current, { id: toastId, status: 'error', title, message }),
      );
      scheduleDismiss(toastId, ERROR_DISMISS_DELAY);
      return toastId;
    },
    [scheduleDismiss],
  );

  const pauseTimer = useCallback((id: string) => {
    pausedIds.current.add(id);
    const timer = timers.current.get(id);
    if (!timer || timer.timeout === null) return;
    clearTimeout(timer.timeout);
    timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
    timer.timeout = null;
  }, []);

  const resumeTimer = useCallback(
    (id: string) => {
      pausedIds.current.delete(id);
      const timer = timers.current.get(id);
      if (!timer || timer.timeout !== null) return;
      if (timer.remaining === 0) {
        dismiss(id);
        return;
      }
      scheduleDismiss(id, timer.remaining);
    },
    [dismiss, scheduleDismiss],
  );

  useEffect(
    () => () => {
      timers.current.forEach((timer) => {
        if (timer.timeout !== null) clearTimeout(timer.timeout);
      });
      timers.current.clear();
      pausedIds.current.clear();
    },
    [],
  );

  const value = useMemo(
    () => ({ notifyPending, notifySuccess, notifyError, dismiss }),
    [notifyPending, notifySuccess, notifyError, dismiss],
  );

  return (
    <TransactionToastContext.Provider value={value}>
      {children}
      <div className="loom-transaction-toasts" aria-live="polite" aria-relevant="additions text">
        {toasts
          .filter((toast) => toast.status !== 'error')
          .map((toast) => (
            <ToastCard
              key={toast.id}
              toast={toast}
              onDismiss={dismiss}
              onPause={pauseTimer}
              onResume={resumeTimer}
            />
          ))}
      </div>
      <div
        className="loom-transaction-toasts loom-transaction-toasts--assertive"
        aria-live="assertive"
        aria-relevant="additions text"
      >
        {toasts
          .filter((toast): toast is ErrorToast => toast.status === 'error')
          .map((toast) => (
            <ToastCard
              key={toast.id}
              toast={toast}
              onDismiss={dismiss}
              onPause={pauseTimer}
              onResume={resumeTimer}
            />
          ))}
      </div>
    </TransactionToastContext.Provider>
  );
}

export function useTransactionToast(): TransactionToastContextValue {
  const context = useContext(TransactionToastContext);
  if (!context) {
    throw new Error('useTransactionToast must be used within a TransactionToastProvider');
  }
  return context;
}

interface ToastCardProps {
  toast: TransactionToast;
  onDismiss: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
}

function ToastCard({ toast, onDismiss, onPause, onResume }: ToastCardProps): React.ReactElement {
  const isError = toast.status === 'error';
  const url =
    toast.status !== 'error' && toast.hash ? explorerUrl(toast.hash, toast.network) : undefined;

  return (
    <div
      className={`loom-transaction-toast loom-transaction-toast--${toast.status}`}
      role={isError ? 'alert' : 'status'}
      onMouseEnter={() => onPause(toast.id)}
      onMouseLeave={() => onResume(toast.id)}
      onFocus={() => onPause(toast.id)}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          onResume(toast.id);
        }
      }}
    >
      <div className="loom-transaction-toast__content">
        <strong className="loom-transaction-toast__title">{toast.title}</strong>
        <span className="loom-transaction-toast__status">
          {toast.status === 'pending'
            ? 'Pending...'
            : toast.status === 'success'
              ? 'Confirmed'
              : 'Failed'}
        </span>
        {isError && <span className="loom-transaction-toast__message">{toast.message}</span>}
        {url && (
          <a className="loom-transaction-toast__link" href={url} target="_blank" rel="noreferrer">
            View on Stellar Expert
          </a>
        )}
      </div>
      <button
        className="loom-transaction-toast__dismiss"
        type="button"
        aria-label={`Dismiss ${toast.title} notification`}
        onClick={() => onDismiss(toast.id)}
      >
        <span aria-hidden="true">&times;</span>
      </button>
    </div>
  );
}
