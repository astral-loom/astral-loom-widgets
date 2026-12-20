import React from 'react';
import { render } from '@testing-library/react';
import { AccountSignerEditor } from '../AccountSignerEditor';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  AccountSignerEditor: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <AccountSignerEditor
            currentSigners={[]}
            currentThresholds={{
              masterWeight: 1,
              lowThreshold: 0,
              medThreshold: 0,
              highThreshold: 0,
            }}
            onSubmit={() => {}}
          />,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
