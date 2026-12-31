import React from 'react';
import { act, render } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import { AssetVerificationBadge, clearAssetVerificationCache } from '../AssetVerificationBadge';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

/** A minimal response that resolves on microtasks only, so it works under fake timers. */
function fakeResponse(status: number, body: string): Response {
  return { status, text: () => Promise.resolve(body) } as unknown as Response;
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 30; turn++) {
      await Promise.resolve();
    }
  });
}

export default (harness: CleanupHarness) => ({
  AssetVerificationBadge: [
    {
      name: 'renders the native pill and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<AssetVerificationBadge assetCode="XLM" />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
    {
      name: 'renders an invalid-issuer pill and unmounts without scheduling timers',
      run: async () => {
        const { unmount } = render(<AssetVerificationBadge assetCode="USDC" issuer="GBAD" />);
        unmount();
        harness.expectNoPendingTimers();
      },
    },
    {
      name: 'leaves no timers behind once a lookup has finished and the badge unmounts',
      run: async () => {
        clearAssetVerificationCache();
        const issuer = Keypair.random().publicKey();
        const toml = `[[CURRENCIES]]\ncode = "USDC"\nissuer = "${issuer}"\n`;
        const fetchFn = (url: string): Promise<Response> =>
          Promise.resolve(
            url.includes('/accounts/')
              ? fakeResponse(200, JSON.stringify({ home_domain: 'circle.com' }))
              : fakeResponse(200, toml),
          );
        const { unmount } = render(
          <AssetVerificationBadge assetCode="USDC" issuer={issuer} fetchFn={fetchFn} />,
        );
        await flushMicrotasks();
        unmount();
        harness.expectNoPendingTimers();
        clearAssetVerificationCache();
      },
    },
  ],
});
