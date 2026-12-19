/**
 * Timer-cleanup scenario for <PortfolioDashboard />, loaded by the cleanup
 * regression suite (src/__tests__/cleanup-regression.test.tsx), which mocks
 * Horizon and passes in its harness. Vitest does not run this file on its
 * own: it only matches `*.test.tsx`.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import type { Mock } from 'vitest';
import { PortfolioDashboard } from '../PortfolioDashboard';

/** The parts of the suite's CleanupHarness this scenario uses. */
interface Harness {
  state: { accountCall: Mock; operationsCall: Mock };
  accountKey: string;
  counterpartyKey: string;
  deferred: <T>() => { promise: Promise<T>; resolve: (value: T) => void };
  flushAsync: () => Promise<void>;
  expectNoPendingTimers: () => void;
  mockClipboard: (writeText: () => Promise<void>) => void;
  payment: (id: string) => unknown;
}

export default function portfolioDashboardCleanup(harness: Harness) {
  const { state, accountKey, counterpartyKey, deferred, flushAsync } = harness;
  return {
    PortfolioDashboard: [
      {
        name: 'leaves nothing behind when unmounted mid-switch with the receive drawer open',
        run: async () => {
          harness.mockClipboard(() => Promise.resolve());
          state.accountCall.mockResolvedValue({ balances: [] });
          state.operationsCall.mockResolvedValue({ records: [harness.payment('1')] });

          const { unmount } = render(
            <PortfolioDashboard
              accounts={[{ publicKey: accountKey, label: 'Main' }, { publicKey: counterpartyKey }]}
            />,
          );
          await flushAsync();

          // Start the Copy reset timer, open the receive drawer, then switch
          // accounts and unmount while the new account's balances are loading.
          fireEvent.click(screen.getByRole('button', { name: 'Copy public key' }));
          await flushAsync();
          fireEvent.click(screen.getByRole('button', { name: 'Receive' }));

          const pending = deferred<{ balances: unknown[] }>();
          state.accountCall.mockReturnValue(pending.promise);
          fireEvent.click(screen.getAllByRole('tab')[1]);

          unmount();
          pending.resolve({ balances: [] });
          await flushAsync();

          harness.expectNoPendingTimers();
        },
      },
    ],
  };
}
