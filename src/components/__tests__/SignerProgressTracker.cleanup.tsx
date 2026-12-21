import React from 'react';
import { render } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { SignerProgressTracker } from '../SignerProgressTracker';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  SignerProgressTracker: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <SignerProgressTracker
            xdr="not-valid-xdr"
            network="testnet"
            signers={[{ key: Keypair.random().publicKey(), weight: 1 }]}
            requiredWeight={1}
          />,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
