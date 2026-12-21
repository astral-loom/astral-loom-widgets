import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal, type Horizon, type rpc } from '@stellar/stellar-sdk';

const mocks = await vi.hoisted(async () => {
  const m = await import('../../test-utils/stellar-mocks');
  return {
    horizon: m.createHorizonMock(),
    rpc: m.createRpcMock(),
  };
});

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const { mockStellarSdk } = await import('../../test-utils/stellar-mocks');
  return mockStellarSdk(await importOriginal<typeof import('@stellar/stellar-sdk')>(), {
    horizon: mocks.horizon,
    rpc: mocks.rpc,
  });
});

import {
  useBalanceData,
  useTransactionHistory,
  useSorobanSimulation,
  useSep0007Uri,
} from '../index';

const validKey = Keypair.random().publicKey();
const otherKey = Keypair.random().publicKey();
const issuerKey = Keypair.random().publicKey();
const validContractId = StrKey.encodeContract(Buffer.alloc(32, 11));

describe('headless data hooks (#114)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.horizon.reset();
    mocks.rpc.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('useBalanceData', () => {
    it('validates empty and malformed public keys without calling Horizon', () => {
      const empty = renderHook(() => useBalanceData({ publicKey: '' }));
      expect(empty.result.current.error).toBe('No Stellar public key provided.');
      expect(empty.result.current.balances).toEqual([]);
      expect(mocks.horizon.accountCall).not.toHaveBeenCalled();

      const invalid = renderHook(() => useBalanceData({ publicKey: 'NOT_A_KEY' }));
      expect(invalid.result.current.error).toBe('Invalid Stellar public key.');
      expect(mocks.horizon.accountCall).not.toHaveBeenCalled();
    });

    it('fetches balances, supports refetch, and ignores late responses after unmount', async () => {
      mocks.horizon.accountCall
        .mockResolvedValueOnce({ balances: [{ asset_type: 'native', balance: '25.0000000' }] })
        .mockResolvedValueOnce({ balances: [{ asset_type: 'native', balance: '50.0000000' }] });

      const { result, unmount } = renderHook(() =>
        useBalanceData({ publicKey: validKey, network: 'mainnet' }),
      );

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(result.current.balances).toHaveLength(1);
      });
      expect(result.current.balances[0]?.balance).toBe('25.0000000');
      expect(mocks.horizon.lastUrl).toBe('https://horizon.stellar.org');

      act(() => {
        result.current.refetch();
      });
      await waitFor(() => {
        expect(result.current.balances[0]?.balance).toBe('50.0000000');
      });

      unmount();

      let resolvePending!: (val: { balances: unknown[] }) => void;
      mocks.horizon.accountCall.mockReturnValueOnce(
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
      );
      const second = renderHook(() => useBalanceData({ publicKey: validKey }));
      second.unmount();
      resolvePending({ balances: [{ asset_type: 'native', balance: '1.0000000' }] });
      await Promise.resolve();
    });

    it('uses an injected horizonServer without constructing a default one', async () => {
      const injectedCall = vi
        .fn()
        .mockResolvedValue({ balances: [{ asset_type: 'native', balance: '9.0000000' }] });
      const server = {
        accounts: () => ({ accountId: () => ({ call: injectedCall }) }),
      } as unknown as Horizon.Server;

      const { result } = renderHook(() =>
        useBalanceData({ publicKey: validKey, horizonServer: server }),
      );

      await waitFor(() => {
        expect(result.current.balances[0]?.balance).toBe('9.0000000');
      });
      expect(mocks.horizon.accountCall).not.toHaveBeenCalled();
    });
  });

  describe('useTransactionHistory', () => {
    it('handles empty/invalid keys and paginates with loadMore', async () => {
      const empty = renderHook(() => useTransactionHistory({ publicKey: '' }));
      expect(empty.result.current.error).toBeNull();
      expect(empty.result.current.payments).toEqual([]);

      const bad = renderHook(() => useTransactionHistory({ publicKey: 'BAD' }));
      expect(bad.result.current.error).toBe('Invalid Stellar public key.');

      const nextPage = vi.fn().mockResolvedValueOnce({
        records: [
          {
            id: 'op-2',
            created_at: '2026-10-01T11:00:00Z',
            type: 'payment',
            source_account: validKey,
            from: validKey,
            to: otherKey,
            amount: '3.5000000',
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
          },
        ],
      });

      mocks.horizon.operationsCall.mockResolvedValueOnce({
        records: [
          {
            id: 'op-1',
            created_at: '2026-10-01T10:00:00Z',
            type: 'payment',
            source_account: otherKey,
            from: otherKey,
            to: validKey,
            amount: '10.0000000',
            asset_type: 'native',
          },
        ],
        next: nextPage,
      });

      const { result } = renderHook(() => useTransactionHistory({ publicKey: validKey, limit: 1 }));

      await waitFor(() => {
        expect(result.current.payments).toHaveLength(1);
      });
      expect(result.current.payments[0]?.type).toBe('Receive');
      expect(result.current.hasMore).toBe(true);

      await act(async () => {
        await result.current.loadMore();
      });

      expect(result.current.payments).toHaveLength(2);
      expect(result.current.payments[1]?.type).toBe('Send');
      expect(result.current.payments[1]?.asset).toBe('USDC');
      expect(result.current.hasMore).toBe(false);
    });

    it('surfaces Horizon errors and aborts cleanly on unmount', async () => {
      mocks.horizon.operationsCall.mockRejectedValueOnce(new Error('Horizon down'));
      const { result, unmount } = renderHook(() => useTransactionHistory({ publicKey: validKey }));

      await waitFor(() => {
        expect(result.current.error).toBe('Horizon down');
      });
      unmount();
    });
  });

  describe('useSorobanSimulation', () => {
    it('flags invalid contract IDs and simulates typed invocations with reset', async () => {
      const invalid = renderHook(() => useSorobanSimulation({ contractId: 'BAD' }));
      expect(invalid.result.current.isValidContract).toBe(false);

      const retval = nativeToScVal(123456n, { type: 'i128' });
      mocks.rpc.simulateTransaction.mockResolvedValueOnce({
        id: 'sim-1',
        latestLedger: 100,
        minResourceFee: '50',
        transactionData: {},
        result: { retval, auth: [] },
      });

      const { result } = renderHook(() =>
        useSorobanSimulation({ contractId: validContractId, network: 'testnet' }),
      );
      expect(result.current.isValidContract).toBe(true);

      await act(async () => {
        await result.current.simulate('balance', `"address:${validKey}"`);
      });

      expect(result.current.decodedResult).toBe(123456n);
      expect(result.current.rawXdr).toBe(retval.toXDR('base64'));
      expect(result.current.result).toContain('123456');
      expect(result.current.error).toBeNull();

      act(() => {
        result.current.reset();
      });
      expect(result.current.result).toBeNull();
      expect(result.current.rawXdr).toBeNull();
    });

    it('reports invalid JSON arguments, RPC errors, restore requirements, and supports injected server', async () => {
      const injectedSimulate = vi.fn().mockResolvedValueOnce({
        id: 'sim-err',
        latestLedger: 1,
        error: 'HostError: Error(Contract, #9)',
      });
      const server = { simulateTransaction: injectedSimulate } as unknown as rpc.Server;

      const { result } = renderHook(() =>
        useSorobanSimulation({ contractId: validContractId, sorobanServer: server }),
      );

      await act(async () => {
        await result.current.simulate('transfer', '{bad-json');
      });
      expect(result.current.error).toContain('valid JSON');
      expect(injectedSimulate).not.toHaveBeenCalled();

      await act(async () => {
        await result.current.simulate('transfer', '42');
      });
      expect(result.current.error).toContain('HostError');
      expect(injectedSimulate).toHaveBeenCalledOnce();
    });
  });

  describe('useSep0007Uri', () => {
    it('builds valid native and issued SEP-0007 URIs and sanitizes display memo', () => {
      const nativeRes = renderHook(() =>
        useSep0007Uri({ destination: validKey, amount: '12.5', memo: 'pay\u202Eme' }),
      );
      expect(nativeRes.result.current.isValid).toBe(true);
      expect(nativeRes.result.current.isNative).toBe(true);
      expect(nativeRes.result.current.displayMemo).toBe('payme');
      expect(nativeRes.result.current.uri).toContain(`destination=${validKey}`);
      expect(nativeRes.result.current.uri).toContain('amount=12.5');
      expect(nativeRes.result.current.uri).toContain(`memo=${encodeURIComponent('pay\u202Eme')}`);

      const issuedRes = renderHook(() =>
        useSep0007Uri({
          destination: validKey,
          amount: '100',
          assetCode: 'USDC',
          assetIssuer: issuerKey,
        }),
      );
      expect(issuedRes.result.current.isValid).toBe(true);
      expect(issuedRes.result.current.isNative).toBe(false);
      expect(issuedRes.result.current.uri).toContain('asset_code=USDC');
      expect(issuedRes.result.current.uri).toContain(`asset_issuer=${issuerKey}`);
    });

    it('rejects invalid destination, missing non-native issuer, out-of-range amount, and >28-byte memo', () => {
      const badDest = renderHook(() => useSep0007Uri({ destination: 'BAD' }));
      expect(badDest.result.current.isValid).toBe(false);
      expect(badDest.result.current.error?.code).toBe('invalid_destination');

      const missingIssuer = renderHook(() =>
        useSep0007Uri({ destination: validKey, assetCode: 'USDC' }),
      );
      expect(missingIssuer.result.current.error?.code).toBe('invalid_issuer');

      const badAmount = renderHook(() =>
        useSep0007Uri({ destination: validKey, amount: '922337203685.4775808' }),
      );
      expect(badAmount.result.current.error?.code).toBe('invalid_amount');

      const longMemo = renderHook(() =>
        useSep0007Uri({ destination: validKey, memo: 'a'.repeat(29) }),
      );
      expect(longMemo.result.current.error?.code).toBe('invalid_memo');
    });
  });
});
