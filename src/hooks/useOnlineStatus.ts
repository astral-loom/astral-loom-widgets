import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function getSnapshot(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Server and hydration render: assume online so SSR markup never shows an offline notice. */
function getServerSnapshot(): boolean {
  return true;
}

/**
 * Tracks the browser's connectivity (`navigator.onLine` plus the window `online` /
 * `offline` events). Defaults to `true` where `window` / `navigator` do not exist (SSR).
 * Listeners are removed on unmount.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Returns a `reloadKey` that changes once each time connectivity returns while
 * `hasError` is true and `enabled` is set. Add it to a fetch effect's dependencies
 * to refetch the failed request on reconnect.
 */
export function useReconnectRetry(enabled: boolean, hasError: boolean): number {
  const online = useOnlineStatus();
  const wasOffline = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);
  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    if (enabled && hasError) retry();
  }, [online, enabled, hasError, retry]);

  return reloadKey;
}
