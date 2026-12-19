import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrKey, nativeToScVal } from '@stellar/stellar-sdk';

const rpcState = vi.hoisted(() => ({
  rpcUrl: '',
  getLatestLedgerMock: vi.fn(),
  getEventsMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        constructor(url: string) {
          rpcState.rpcUrl = url;
        }
        getLatestLedger() {
          return rpcState.getLatestLedgerMock();
        }
        getEvents(req: unknown) {
          return rpcState.getEventsMock(req);
        }
      },
    },
  };
});

import { SorobanEventFeed } from '../SorobanEventFeed';

const VALID_CONTRACT = StrKey.encodeContract(new Uint8Array(32).fill(7));

function makeEvent(id: string, ledger: number, topicName: string, amount: bigint) {
  return {
    id,
    type: 'contract',
    ledger,
    ledgerClosedAt: '2026-12-19T12:00:00Z',
    contractId: VALID_CONTRACT,
    pagingToken: id,
    inSuccessfulContractCall: true,
    topic: [nativeToScVal(topicName, { type: 'symbol' })],
    value: nativeToScVal(amount, { type: 'i128' }),
    txHash: 'abc123',
  };
}

describe('SorobanEventFeed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcState.rpcUrl = '';
    rpcState.getLatestLedgerMock.mockResolvedValue({ sequence: 500 });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('validates contract IDs via StrKey.isValidContract before polling', () => {
    render(<SorobanEventFeed contractId="NOT_A_CONTRACT" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Soroban contract ID');
    expect(rpcState.getEventsMock).not.toHaveBeenCalled();

    cleanup();
    render(<SorobanEventFeed contractIds={[]} />);
    expect(screen.getByRole('alert').textContent).toContain('At least one Soroban contract ID');
    expect(rpcState.getEventsMock).not.toHaveBeenCalled();
  });

  it('deduplicates events across polls, enforces maxEvents ring buffer, and decodes BigInt payloads', async () => {
    vi.useFakeTimers();
    rpcState.getEventsMock
      .mockResolvedValueOnce({
        latestLedger: 505,
        events: [
          makeEvent('evt-1', 501, 'transfer', 1000000000000000000n),
          makeEvent('evt-2', 502, 'mint', 250n),
        ],
      })
      .mockResolvedValueOnce({
        latestLedger: 506,
        events: [
          makeEvent('evt-2', 502, 'mint', 250n), // duplicate
          makeEvent('evt-3', 506, 'swap', 999n),
        ],
      });

    const view = render(
      <SorobanEventFeed
        contractId={VALID_CONTRACT}
        startLedger={500}
        pollIntervalMs={1000}
        maxEvents={2}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('transfer')).toBeTruthy();
    expect(screen.getByText('mint')).toBeTruthy();

    // Advance to next poll cycle
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    // Ring buffer maxEvents=2 keeps evt-3 (swap) and evt-2 (mint), drops evt-1 (transfer)
    expect(screen.getByText('swap')).toBeTruthy();
    expect(screen.getByText('mint')).toBeTruthy();
    expect(screen.queryByText('transfer')).toBeNull();

    // Expand payload and verify BigInt-safe serialization
    const expandBtns = screen.getAllByRole('button', { name: 'View payload' });
    fireEvent.click(expandBtns[0]!);
    expect(screen.getByText(/"999"/)).toBeTruthy();

    // Topic search filter narrows displayed events
    fireEvent.change(screen.getByLabelText('Filter events by topic'), {
      target: { value: 'mint' },
    });
    expect(screen.getByText('mint')).toBeTruthy();
    expect(screen.queryByText('swap')).toBeNull();

    // Unmount cleans up all scheduled timers
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses and resumes polling cleanly with zero leaked timers', async () => {
    vi.useFakeTimers();
    rpcState.getEventsMock.mockResolvedValue({
      latestLedger: 501,
      events: [],
    });

    const view = render(
      <SorobanEventFeed contractId={VALID_CONTRACT} startLedger={500} pollIntervalMs={1000} />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(rpcState.getEventsMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);

    // Pause clears pending timer and stops polling
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(vi.getTimerCount()).toBe(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(rpcState.getEventsMock).toHaveBeenCalledTimes(1);

    // Resume restarts polling
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpcState.getEventsMock).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('auto-resolves startLedger via getLatestLedger, handles RPC errors, Contract objects, and empty filter states', async () => {
    vi.useFakeTimers();
    rpcState.getLatestLedgerMock.mockResolvedValueOnce({ sequence: 200 });
    rpcState.getEventsMock.mockRejectedValueOnce(new Error('RPC timeout')).mockResolvedValueOnce({
      latestLedger: 205,
      events: [
        {
          id: 'evt-obj',
          type: 'contract',
          ledger: 204,
          ledgerClosedAt: '2026-12-19T12:00:00Z',
          contractId: { contractId: () => VALID_CONTRACT },
          topic: [42, { complex: 1n }],
          value: { amount: 500n },
        },
      ],
    });

    const view = render(<SorobanEventFeed contractId={VALID_CONTRACT} pollIntervalMs={500} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(rpcState.getLatestLedgerMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('RPC timeout');

    // Next poll succeeds and renders decoded event with Contract.contractId()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByText('42')).toBeTruthy();

    // Toggle expand and collapse
    fireEvent.click(screen.getByRole('button', { name: 'View payload' }));
    expect(screen.getByRole('button', { name: 'Hide payload' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide payload' }));

    // Non-matching topic filter shows filtered empty state
    fireEvent.change(screen.getByLabelText('Filter events by topic'), {
      target: { value: 'does-not-match-anything' },
    });
    expect(screen.getByText(/No events match the current topic filter/i)).toBeTruthy();

    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
