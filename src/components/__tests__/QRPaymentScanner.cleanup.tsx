import React from 'react';
import { render, screen } from '@testing-library/react';
import { expect } from 'vitest';
import { QRPaymentScanner } from '../QRPaymentScanner';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  QRPaymentScanner: [
    {
      name: 'mounts in paste mode and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <QRPaymentScanner onScan={() => undefined} defaultMode="paste" />,
        );
        expect(screen.getByRole('button', { name: 'Parse URI' })).toBeTruthy();
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
