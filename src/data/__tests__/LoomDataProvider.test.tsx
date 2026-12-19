import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  callMock: vi.fn(),
  constructed: 0,
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor() {
          state.constructed += 1;
        }
        accounts() {
          return { accountId: () => ({ call: state.callMock }) };
        }
      },
    },
  };
});

import { BalanceCard } from '../../components/BalanceCard';
import { LoomDataProvider, useLoomInvalidate } from '../LoomDataProvider';
import { createLoomCache, makeCacheKey } from '../cache';

const key = Keypair.random().publicKey();
const otherKey = Keypair.random().publicKey();

const balances = (amount: string) => ({ balances: [{ asset_type: 'native', balance: amount }] });

function Refresh({ publicKey }: { publicKey: string }) {
  const { invalidateAccount } = useLoomInvalidate();
  return (
    <button type="button" onClick={() => invalidateAccount(publicKey)}>
      refresh
    </button>
  );
}

describe('LoomDataProvider', () => {
  const errorSpy = vi.spyOn(console, 'error');

  beforeEach(() => {
    vi.clearAllMocks();
    state.callMock.mockReset();
    state.constructed = 0;
  });

  afterEach(() => {
    cleanup();
    // act() warnings are reported through console.error
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('fires one Horizon request for sibling BalanceCards with the same key and network', async () => {
    state.callMock.mockResolvedValue(balances('10.0000000'));
    const cache = createLoomCache();
    render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} network="testnet" />
        <BalanceCard publicKey={key} network="testnet" />
      </LoomDataProvider>,
    );
    expect(await screen.findAllByText('10.0000000')).toHaveLength(2);
    expect(state.callMock).toHaveBeenCalledTimes(1);
  });

  it('does not share across different networks or public keys', async () => {
    state.callMock.mockResolvedValue(balances('1.0000000'));
    const cache = createLoomCache();
    render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} network="testnet" />
        <BalanceCard publicKey={key} network="mainnet" />
        <BalanceCard publicKey={otherKey} network="testnet" />
      </LoomDataProvider>,
    );
    expect(await screen.findAllByText('1.0000000')).toHaveLength(3);
    expect(state.callMock).toHaveBeenCalledTimes(3);
  });

  it('works standalone without a provider', async () => {
    state.callMock.mockResolvedValue(balances('7.0000000'));
    render(
      <>
        <BalanceCard publicKey={key} />
        <BalanceCard publicKey={key} />
      </>,
    );
    expect(await screen.findAllByText('7.0000000')).toHaveLength(2);
    expect(state.callMock).toHaveBeenCalledTimes(2);
  });

  it('surfaces errors from the shared request', async () => {
    state.callMock.mockRejectedValue(new Error('Horizon unavailable'));
    render(
      <LoomDataProvider cache={createLoomCache()}>
        <BalanceCard publicKey={key} />
      </LoomDataProvider>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain('Horizon unavailable');
  });

  it('serves fresh cached data to a later mount without refetching', async () => {
    state.callMock.mockResolvedValue(balances('3.0000000'));
    const cache = createLoomCache({ staleTimeMs: 60000 });
    const first = render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} />
      </LoomDataProvider>,
    );
    await screen.findByText('3.0000000');
    first.unmount();
    render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} />
      </LoomDataProvider>,
    );
    expect(screen.getByText('3.0000000')).toBeTruthy();
    expect(state.callMock).toHaveBeenCalledTimes(1);
  });

  it('invalidateAccount() revalidates in the background without an empty-state flicker', async () => {
    state.callMock.mockResolvedValueOnce(balances('1.0000000'));
    const cache = createLoomCache();
    render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} />
        <Refresh publicKey={key} />
      </LoomDataProvider>,
    );
    await screen.findByText('1.0000000');

    let resolveNext!: (v: ReturnType<typeof balances>) => void;
    state.callMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNext = resolve;
      }),
    );
    await act(async () => {
      screen.getByRole('button', { name: 'refresh' }).click();
    });

    expect(state.callMock).toHaveBeenCalledTimes(2);
    // Old data stays visible while the refetch is pending.
    expect(screen.getByText('1.0000000')).toBeTruthy();
    expect(screen.queryByText('No balances found.')).toBeNull();
    expect(screen.queryByText('Loading balances...')).toBeNull();

    await act(async () => {
      resolveNext(balances('2.0000000'));
    });
    expect(screen.getByText('2.0000000')).toBeTruthy();
  });

  it('keeps showing cached data when a background revalidation fails', async () => {
    state.callMock.mockResolvedValueOnce(balances('5.0000000'));
    const cache = createLoomCache();
    render(
      <LoomDataProvider cache={cache}>
        <BalanceCard publicKey={key} />
      </LoomDataProvider>,
    );
    await screen.findByText('5.0000000');
    state.callMock.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      cache.invalidateAll();
    });
    expect(screen.getByText('5.0000000')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('createLoomCache', () => {
  it('dedupes concurrent subscribers and refetches once if invalidated mid-flight', async () => {
    const cache = createLoomCache();
    const parts = { resource: 'r', publicKey: key, network: 'testnet' as const };
    let resolve!: (v: number) => void;
    const fetcher = vi
      .fn()
      .mockReturnValueOnce(new Promise<number>((r) => (resolve = r)))
      .mockResolvedValue(2);
    const seen: Array<number | undefined> = [];
    const listener = (s: { data: number | undefined }) => seen.push(s.data);
    cache.subscribe(parts, fetcher, listener);
    cache.subscribe(parts, fetcher, listener);
    expect(fetcher).toHaveBeenCalledTimes(1);
    cache.invalidateAccount(key);
    cache.invalidateAccount(key);
    resolve(1);
    await vi.waitFor(() => expect(cache.peek(parts)?.data).toBe(2));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(makeCacheKey(parts)).toContain(key);
  });

  it('does not fetch for invalidated entries nobody is subscribed to', async () => {
    const cache = createLoomCache();
    const parts = { resource: 'r', publicKey: key, network: 'testnet' as const };
    const fetcher = vi.fn().mockResolvedValue(1);
    const unsubscribe = cache.subscribe(parts, fetcher, () => {});
    await vi.waitFor(() => expect(cache.peek(parts)?.data).toBe(1));
    unsubscribe();
    cache.invalidateAll();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
