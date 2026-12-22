import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AssetPriceTicker,
  buildTradeAggregationsUrl,
  summarizeAggregations,
} from '../components/AssetPriceTicker';

const USDC = { code: 'USDC', issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' };

function mockFetch(records: unknown[]) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ _embedded: { records } }),
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('summarizeAggregations', () => {
  it('computes latest close, 24h change from first open, and base volume', () => {
    const summary = summarizeAggregations([
      { timestamp: 't1', open: '0.1000', close: '0.1100', base_volume: '1000' },
      { timestamp: 't2', open: '0.1100', close: '0.1024', base_volume: '500.5' },
    ]);
    expect(summary.status).toBe('ready');
    expect(summary.price).toBeCloseTo(0.1024);
    expect(summary.changePercent).toBeCloseTo(2.4);
    expect(summary.baseVolume).toBeCloseTo(1500.5);
  });

  it('returns empty for zero-trade pairs', () => {
    expect(summarizeAggregations([]).status).toBe('empty');
  });
});

describe('buildTradeAggregationsUrl', () => {
  it('builds a 24h hourly query with native base and credit counter', () => {
    const url = buildTradeAggregationsUrl(
      'https://horizon.stellar.org/',
      { code: 'XLM' },
      USDC,
      new Date('2026-12-19T12:00:00Z'),
    );
    expect(url).toContain('/trade_aggregations?');
    expect(url).toContain('base_asset_type=native');
    expect(url).toContain('counter_asset_type=credit_alphanum4');
    expect(url).toContain('counter_asset_code=USDC');
    expect(url).toContain('resolution=3600000');
  });
});

describe('AssetPriceTicker', () => {
  it('renders price with arrow, sign and percent', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch([
        { timestamp: 't1', open: '0.1000', close: '0.1100', base_volume: '1000' },
        { timestamp: 't2', open: '0.1100', close: '0.1024', base_volume: '500' },
      ]),
    );
    render(<AssetPriceTicker baseAsset={{ code: 'XLM' }} counterAsset={USDC} />);
    expect(await screen.findByText('0.1024')).toBeTruthy();
    expect(screen.getByText(/▲ \+2\.40%/)).toBeTruthy();
    expect(
      screen.getByText(
        (_, element) => element?.textContent?.replace(/\s+/g, ' ').trim() === '24h vol 1,500 XLM',
      ),
    ).toBeTruthy();
  });

  it('shows No recent trades for zero-trade pairs', async () => {
    vi.stubGlobal('fetch', mockFetch([]));
    render(<AssetPriceTicker baseAsset={{ code: 'XLM' }} counterAsset={USDC} />);
    expect(await screen.findByText('No recent trades')).toBeTruthy();
  });

  it('refreshes on interval and cleans up on unmount', async () => {
    vi.useFakeTimers();
    const fetchMock = mockFetch([{ timestamp: 't1', open: '1', close: '1', base_volume: '10' }]);
    vi.stubGlobal('fetch', fetchMock);
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    const { unmount } = render(
      <AssetPriceTicker baseAsset={{ code: 'XLM' }} counterAsset={USDC} refreshIntervalMs={5000} />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
