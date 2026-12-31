import React from 'react';
import { render } from '@testing-library/react';
import { KeypairGeneratorWidget } from '../KeypairGeneratorWidget';
import { OrderbookViewer } from '../OrderbookViewer';
import { PaymentReceiptCard } from '../PaymentReceiptCard';
import { Sep7UriPreview } from '../Sep7UriPreview';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

const PUBLIC_KEY = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';

export default (harness: CleanupHarness) => ({
  KeypairGeneratorWidget: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<KeypairGeneratorWidget />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  OrderbookViewer: [
    {
      name: 'unmounts a refreshing book without leaving timers behind',
      run: async () => {
        // A non-native asset with no issuer is rejected before Horizon is called.
        const { unmount } = render(
          <OrderbookViewer
            selling={{ code: 'XLM' }}
            buying={{ code: 'USDC' }}
            refreshIntervalMs={60_000}
          />,
        );
        await harness.flushAsync();
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  Sep7UriPreview: [
    {
      name: 'mounts and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(
          <Sep7UriPreview uri={`web+stellar:pay?destination=${PUBLIC_KEY}&amount=1`} />,
        );
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
  PaymentReceiptCard: [
    {
      name: 'unmounts a card with an invalid hash without lookups or timers',
      run: async () => {
        const { unmount } = render(<PaymentReceiptCard txHash="not-a-hash" network="testnet" />);
        await harness.flushAsync();
        unmount();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
