import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { AddressInput } from '../AddressInput';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  AddressInput: [
    {
      name: 'clears a pending federation debounce when unmounted',
      run: async () => {
        const resolver = () =>
          Promise.resolve({
            accountId: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
          });
        const { unmount } = render(
          <AddressInput value="alice*example.com" resolveFederation={resolver} />,
        );
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
    {
      name: 'ignores a federation response after unmount',
      run: async () => {
        const lookup = harness.deferred<{ accountId: string }>();
        const resolver = () => lookup.promise;
        const { unmount } = render(
          <AddressInput value="alice*example.com" resolveFederation={resolver} />,
        );
        await act(async () => {
          await vi.advanceTimersByTimeAsync(300);
        });
        expect(screen.getByRole('status')).toBeTruthy();
        unmount();
        lookup.resolve({ accountId: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF' });
        await harness.flushAsync();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
