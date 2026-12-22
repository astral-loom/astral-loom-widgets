import React from 'react';
import { render } from '@testing-library/react';
import { AssetSelector } from '../AssetSelector';
import { ClaimableBalancesList } from '../ClaimableBalancesList';
import { LiquidityPoolCard } from '../LiquidityPoolCard';
import { SessionTimeoutNotice } from '../SessionTimeoutNotice';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

const PUBLIC_KEY = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const ASSET = { code: 'USDC', issuer: PUBLIC_KEY };

export default (harness: CleanupHarness) => ({
  AssetSelector: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<AssetSelector assets={[ASSET]} onChange={() => {}} />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  ClaimableBalancesList: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<ClaimableBalancesList publicKey={PUBLIC_KEY} />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  LiquidityPoolCard: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<LiquidityPoolCard poolId={'a'.repeat(64)} />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  SessionTimeoutNotice: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <SessionTimeoutNotice reason="expired" onReconnect={() => {}} />,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
