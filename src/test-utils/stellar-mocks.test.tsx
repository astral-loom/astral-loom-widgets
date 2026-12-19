import { describe, it, expect, vi } from 'vitest';
import { StrKey, rpc } from '@stellar/stellar-sdk';
import {
  STELLAR_KEYS,
  createActWarningDetector,
  createHorizonMock,
  createRpcMock,
  feeStatsResponse,
  makeAccountId,
  operationsPage,
  orderbookResponse,
  paymentRecord,
  simulateError,
  simulateRestore,
  simulateSuccess,
} from './stellar-mocks';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServerFn = (...a: unknown[]) => any;

describe('stellar-mocks', () => {
  it('produces deterministic, valid StrKeys for both networks', () => {
    expect(makeAccountId(1)).toBe(makeAccountId(1));
    for (const net of ['testnet', 'mainnet'] as const) {
      const k = STELLAR_KEYS[net];
      expect(StrKey.isValidEd25519PublicKey(k.account)).toBe(true);
      expect(StrKey.isValidEd25519PublicKey(k.issuer)).toBe(true);
      expect(StrKey.isValidContract(k.contract)).toBe(true);
    }
    expect(STELLAR_KEYS.testnet.account).not.toBe(STELLAR_KEYS.mainnet.account);
  });

  it('Horizon mock serves accounts, operations, fee stats and orderbooks', async () => {
    const h = createHorizonMock();
    h.accountCall.mockResolvedValue({ balances: [] });
    h.operationsCall.mockResolvedValue(operationsPage([paymentRecord()]));
    h.feeStats.mockResolvedValue(feeStatsResponse());
    h.orderbookCall.mockResolvedValue(orderbookResponse());
    const server = new h.Server('https://h.example') as Record<
      string,
      (...a: unknown[]) => ServerFn
    >;
    expect(h.lastUrl).toBe('https://h.example');
    expect(await server.accounts!().accountId('G').call()).toEqual({ balances: [] });
    const page = await server.operations!().forAccount('G').order().limit().cursor().call();
    expect(page.records).toHaveLength(1);
    expect((await server.feeStats!()).last_ledger_base_fee).toBe('100');
    expect((await server.orderbook!().call()).bids).toHaveLength(1);
    h.reset();
    expect(h.lastUrl).toBe('');
    expect(h.accountCall).not.toHaveBeenCalledTimes(1);
  });

  it('RPC mock simulate factories match the SDK type guards', async () => {
    expect(rpc.Api.isSimulationSuccess(simulateSuccess() as never)).toBe(true);
    expect(rpc.Api.isSimulationRestore(simulateRestore() as never)).toBe(true);
    expect(rpc.Api.isSimulationError(simulateError() as never)).toBe(true);
    const r = createRpcMock();
    r.getEvents.mockResolvedValue({ events: [] });
    r.getLedgerEntries.mockResolvedValue({ entries: [] });
    const server = new r.Server('https://r.example') as Record<
      string,
      (...a: unknown[]) => ServerFn
    >;
    expect(r.lastUrl).toBe('https://r.example');
    expect(await server.getEvents!({})).toEqual({ events: [] });
    expect(await server.getLedgerEntries!('k')).toEqual({ entries: [] });
    r.simulateTransaction.mockResolvedValue(simulateError());
    expect(await server.simulateTransaction!({})).toEqual(simulateError());
    r.reset();
    expect(r.lastUrl).toBe('');
  });

  it('act detector records act() warnings and forwards other errors', () => {
    const d = createActWarningDetector();
    const passthrough = vi.fn();
    const original = console.error;
    console.error = passthrough;
    d.start();
    console.error('Warning: An update to X inside a test was not wrapped in act(...)');
    console.error('something else');
    d.stop();
    console.error = original;
    expect(d.warnings).toHaveLength(1);
    expect(passthrough).toHaveBeenCalledWith('something else');
  });
});
