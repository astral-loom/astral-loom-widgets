import { afterEach, describe, expect, it, vi } from 'vitest';
import { Horizon, rpc } from '@stellar/stellar-sdk';
import { cancelOnAbort, withExponentialRetry } from '../../utils/retry';

describe('withExponentialRetry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([new Horizon.Server('https://example.org'), new rpc.Server('https://example.org')])(
    'cancels the SDK request token on abort',
    async ({ httpClient }) => {
      const controller = new AbortController();
      const use = vi.spyOn(httpClient.interceptors.request, 'use');
      cancelOnAbort(httpClient, controller.signal);
      const config = await use.mock.calls[0][0]({});
      expect(config.cancelToken).toBeDefined();
      controller.abort();
      await config.cancelToken?.promise;
      expect(config.cancelToken?.reason).toBeTruthy();
    },
  );

  it('backs off with jitter for transient HTTP and network failures', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 429 } })
      .mockRejectedValueOnce({ status: 503 })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce('ok');
    const result = withExponentialRetry(fn, { baseDelayMs: 100 });
    for (const [i, ms] of [75, 150, 300].entries()) {
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(fn).toHaveBeenCalledTimes(i + 1);
      await vi.advanceTimersByTimeAsync(1);
    }
    await expect(result).resolves.toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([400, 404, 500])('never retries %i', async (status) => {
    const error = Object.assign(new Error('Network Error'), { response: { status } });
    const fn = vi.fn().mockRejectedValue(error);
    await expect(withExponentialRetry(fn)).rejects.toBe(error);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('stops after the configured retries', async () => {
    vi.useFakeTimers();
    const fn = vi.fn().mockRejectedValue({ status: 503 });
    const result = expect(withExponentialRetry(fn, { maxRetries: 2 })).rejects.toEqual({
      status: 503,
    });
    await vi.runAllTimersAsync();
    await result;
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('rejects promptly during a pending request and never starts an aborted one', async () => {
    const controller = new AbortController();
    const fn = vi.fn(() => new Promise<never>(() => {}));
    const result = withExponentialRetry(fn, controller);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await expect(withExponentialRetry(fn, controller)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fn).toHaveBeenCalledOnce();
  });
});
