import React from 'react';
import { render } from '@testing-library/react';
import { LoomLocaleProvider } from '../LoomLocaleProvider';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  LoomLocaleProvider: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <LoomLocaleProvider>
            <div>x</div>
          </LoomLocaleProvider>,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
