import React from 'react';
import { vi, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmbedGenerator } from '../EmbedGenerator';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  EmbedGenerator: [
    {
      name: 'clears the "Copied!" reset timer when unmounted right after copying',
      run: async () => {
        harness.mockClipboard(() => Promise.resolve());

        const { unmount } = render(
          <EmbedGenerator initialWidget="AssetBadge" initialTheme="light" />,
        );
        await harness.flushAsync();

        fireEvent.click(screen.getByRole('button', { name: 'Copy generated code' }));
        await harness.flushAsync();
        expect(vi.getTimerCount()).toBe(1);

        unmount();
        harness.expectNoPendingTimers();
      },
    },
    {
      name: 'starts no reset timer when unmounted while the clipboard write is pending',
      run: async () => {
        const write = harness.deferred<void>();
        harness.mockClipboard(() => write.promise);

        const { unmount } = render(
          <EmbedGenerator initialWidget="AssetBadge" initialTheme="light" />,
        );
        await harness.flushAsync();

        fireEvent.click(screen.getByRole('button', { name: 'Copy generated code' }));
        unmount();
        write.resolve();
        await harness.flushAsync();

        harness.expectNoPendingTimers();
      },
    },
  ],
});
