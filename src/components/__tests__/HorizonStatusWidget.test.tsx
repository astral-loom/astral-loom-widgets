import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';
import { HorizonStatusWidget, classifyStatus } from '../HorizonStatusWidget';

interface Opts {
  horizon?: 'ok' | 'fail';
  rpc?: 'ok' | 'fail' | 'unhealthy' | 'rpcerror';
  capacity?: string;
}

function mockFetch({ horizon = 'ok', rpc = 'ok', capacity = '0.30' }: Opts = {}) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/fee_stats')) {
      if (horizon === 'fail') throw new Error('network down');
      return new Response(
        JSON.stringify({ ledger_capacity_usage: capacity, max_fee: { p90: '500' } }),
        { status: 200 },
      );
    }
    if (rpc === 'fail') return new Response('{}', { status: 503 });
    if (rpc === 'rpcerror')
      return new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 200 });
    return new Response(
      JSON.stringify({ result: { status: rpc === 'unhealthy' ? 'syncing' : 'healthy' } }),
      { status: 200 },
    );
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function renderSettled(ui: React.ReactElement) {
  const view = render(ui);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  return view;
}

describe('HorizonStatusWidget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('classifies statuses', () => {
    expect(classifyStatus(true, true, 0.2)).toBe('operational');
    expect(classifyStatus(true, true, 0.85)).toBe('congested');
    expect(classifyStatus(true, true, null)).toBe('operational');
    expect(classifyStatus(true, false, 0.2)).toBe('degraded');
    expect(classifyStatus(false, true, 0.2)).toBe('degraded');
    expect(classifyStatus(false, false, null)).toBe('offline');
  });

  it('shows checking, then operational with latencies for both services', async () => {
    mockFetch();
    render(<HorizonStatusWidget network="testnet" />);
    expect(screen.getAllByText('Checking').length).toBeGreaterThan(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('Operational')).toBeTruthy();
    expect(screen.getByText('Horizon').nextElementSibling?.textContent).toMatch(/^\d+ ms$/);
    expect(screen.getByText('Soroban RPC').nextElementSibling?.textContent).toMatch(/^\d+ ms$/);
    expect(screen.getByText('30%')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uses network presets and url overrides', async () => {
    const fn = mockFetch();
    await renderSettled(
      <HorizonStatusWidget
        network="mainnet"
        horizonUrl="https://h.example/"
        rpcUrl="https://r.example"
      />,
    );
    const urls = fn.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain('https://h.example/fee_stats');
    expect(urls).toContain('https://r.example');
    cleanup();
    const fn2 = mockFetch();
    await renderSettled(<HorizonStatusWidget network="mainnet" />);
    expect(fn2.mock.calls.map((c) => String(c[0]))).toContain(
      'https://horizon.stellar.org/fee_stats',
    );
  });

  it('warns about congestion when capacity >= 85%', async () => {
    mockFetch({ capacity: '0.92' });
    await renderSettled(<HorizonStatusWidget network="testnet" />);
    expect(screen.getAllByText('Congested').length).toBeGreaterThan(0);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/92%/);
    expect(alert.textContent).toMatch(/surge fees/i);
    expect(alert.textContent).toMatch(/500 stroops/);
  });

  it('reports degraded when only one service fails', async () => {
    mockFetch({ rpc: 'fail' });
    await renderSettled(<HorizonStatusWidget network="testnet" />);
    expect(screen.getByText('Degraded')).toBeTruthy();
    expect(screen.getByText('Unreachable')).toBeTruthy();
  });

  it.each(['unhealthy', 'rpcerror'] as const)('treats RPC %s as a failure', async (rpc) => {
    mockFetch({ rpc });
    await renderSettled(<HorizonStatusWidget network="testnet" />);
    expect(screen.getByText('Degraded')).toBeTruthy();
  });

  it('reports offline when both services fail', async () => {
    mockFetch({ horizon: 'fail', rpc: 'fail' });
    await renderSettled(<HorizonStatusWidget network="testnet" />);
    expect(screen.getByText('Offline')).toBeTruthy();
    expect(screen.getAllByText('Unreachable')).toHaveLength(2);
    expect(screen.getByText('—')).toBeTruthy();
  });

  it('renders an accessible compact badge', async () => {
    mockFetch({ capacity: '0.9' });
    await renderSettled(<HorizonStatusWidget network="testnet" compact />);
    const badge = screen.getByRole('status');
    expect(badge.getAttribute('tabindex')).toBe('0');
    expect(badge.getAttribute('aria-label')).toMatch(/Congested.*Surge fees likely/);
    expect(badge.className).toContain('loom-hs-compact');
    expect(screen.queryByText('Horizon')).toBeNull();
  });

  it('renders the expanded card by default', async () => {
    mockFetch();
    await renderSettled(<HorizonStatusWidget network="testnet" className="x" />);
    expect(screen.getByLabelText('Network status').className).toContain('loom-hs-card');
    expect(screen.getByLabelText('Network status').className).toContain('x');
    expect(screen.getByLabelText('Service diagnostics')).toBeTruthy();
  });

  it('polls on the interval and clears timers and aborts on unmount', async () => {
    const fn = mockFetch();
    const view = await renderSettled(
      <HorizonStatusWidget network="testnet" refreshIntervalMs={1000} />,
    );
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(fn).toHaveBeenCalledTimes(4);
    const signal = fn.mock.calls[3][1]?.signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('does not poll when refreshIntervalMs is 0', async () => {
    const fn = mockFetch();
    await renderSettled(<HorizonStatusWidget network="testnet" refreshIntervalMs={0} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('ignores results from a request aborted by unmount', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate;
        return new Response('{}', { status: 200 });
      }),
    );
    const view = render(<HorizonStatusWidget network="testnet" />);
    view.unmount();
    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText('Operational')).toBeNull();
  });
});
