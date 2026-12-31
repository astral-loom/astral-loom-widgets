import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { WalletConnectButton } from '../WalletConnectButton';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  WalletConnectButton: [
    {
      name: 'restores a session and unmounts without leaving timers pending',
      run: async () => {
        const adapter = {
          connect: async () => 'GABC',
          getPublicKey: async () => 'GABCDEFGHIJKLMNOPQRSTUVWXYZ',
        };
        const { unmount } = render(<WalletConnectButton adapter={adapter} />);
        await act(async () => {
          await Promise.resolve();
        });
        expect(screen.getByText('Copy')).toBeTruthy();
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
