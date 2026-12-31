import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useOnlineStatus, useReconnectRetry } from '../useOnlineStatus';

function setOnLine(value: boolean) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

describe('useOnlineStatus', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('reads navigator.onLine and follows offline/online events', () => {
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(true);
    setOnLine(false);
    expect(result.current).toBe(false);
    setOnLine(true);
    expect(result.current).toBe(true);
  });

  it('starts offline when navigator.onLine is false', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(false);
  });

  it('removes its window listeners on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useOnlineStatus());
    const added = add.mock.calls.filter(([t]) => t === 'online' || t === 'offline');
    expect(added).toHaveLength(2);
    unmount();
    for (const [type, handler] of added) {
      expect(remove).toHaveBeenCalledWith(type, handler);
    }
  });
});

describe('useReconnectRetry', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bumps the key once per reconnect when enabled and errored', () => {
    const { result } = renderHook(() => useReconnectRetry(true, true));
    expect(result.current).toBe(0);
    setOnLine(false);
    expect(result.current).toBe(0);
    setOnLine(true);
    expect(result.current).toBe(1);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe(1);
  });

  it('does nothing when disabled or without an error', () => {
    const disabled = renderHook(() => useReconnectRetry(false, true));
    const healthy = renderHook(() => useReconnectRetry(true, false));
    setOnLine(false);
    setOnLine(true);
    expect(disabled.result.current).toBe(0);
    expect(healthy.result.current).toBe(0);
  });
});
