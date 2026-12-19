import type { Horizon } from '@stellar/stellar-sdk';

interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  signal?: AbortSignal;
}

function transient(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { response, status, code } = error as {
    response?: { status?: number };
    status?: number;
    code?: string;
  };
  const http = response?.status ?? status;
  if (http !== undefined) return http === 429 || http === 503;
  return (
    ['ERR_NETWORK', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND'].includes(code ?? '') ||
    (error instanceof Error &&
      /failed to fetch|fetch failed|network ?error|load failed|timeout of \d+ms exceeded/i.test(
        error.message,
      ))
  );
}

// SDK call builders take no signal. Each widget owns its server, including
// the client used for subsequent pages.
export function cancelOnAbort(client: Horizon.Server['httpClient'], signal: AbortSignal): void {
  if (!client?.CancelToken) return;
  const cancelToken = new client.CancelToken((cancel) => {
    signal.addEventListener('abort', () => cancel('Request aborted'), { once: true });
  });
  client.interceptors.request.use((config) => ({ ...config, cancelToken }));
}

export async function withExponentialRetry<T>(
  fn: () => Promise<T>,
  { maxRetries = 3, baseDelayMs = 250, signal }: RetryOptions = {},
): Promise<T> {
  signal?.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
  });
  signal?.addEventListener('abort', abort, { once: true });
  try {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      try {
        return await Promise.race([fn(), aborted]);
      } catch (error) {
        if (signal?.aborted || attempt >= maxRetries || !transient(error)) throw error;
        const delay = baseDelayMs * 2 ** attempt * (0.5 + Math.random() * 0.5);
        const sleep = new Promise<void>((resolve) => {
          timer = setTimeout(resolve, delay);
        });
        await Promise.race([sleep, aborted]);
      }
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
