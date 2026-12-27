import React from 'react';
import { render } from '@testing-library/react';
import { ContractMethodSelector } from '../ContractMethodSelector';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  ContractMethodSelector: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <ContractMethodSelector methods={[]} onSelect={() => undefined} />,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
