import React from 'react';
import { render } from '@testing-library/react';
import { xdr } from '@stellar/stellar-sdk';
import { ScValTreeViewer } from '../ScValTreeViewer';
import { SorobanAuthTree } from '../SorobanAuthTree';
import { SorobanRestoreBanner } from '../SorobanRestoreBanner';
import { TransactionSimulatorCard } from '../TransactionSimulatorCard';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  ScValTreeViewer: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<ScValTreeViewer value={xdr.ScVal.scvU32(42)} />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  SorobanAuthTree: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<SorobanAuthTree entries={[]} />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  SorobanRestoreBanner: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<SorobanRestoreBanner minResourceFee="100000" />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  TransactionSimulatorCard: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<TransactionSimulatorCard network="testnet" />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
