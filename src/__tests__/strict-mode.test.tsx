import React, { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

/**
 * Tracks every Horizon request that has been issued but not yet settled or
 * cancelled. The widgets cancel through `cancelOnAbort`, which uses the
 * server's `httpClient.CancelToken`, so the fake client honours that contract.
 */
const net = vi.hoisted(() => ({
  servers: 0,
  inflight: new Set<{ reject: (e: unknown) => void }>(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();

  class FakeHorizonServer {
    private readonly mine = new Set<{ reject: (e: unknown) => void }>();
    httpClient = {
      CancelToken: class {
        constructor(executor: (cancel: (reason: string) => void) => void) {
          executor((reason) => {
            for (const req of [...server.mine]) {
              server.mine.delete(req);
              net.inflight.delete(req);
              req.reject(new Error(reason));
            }
          });
        }
      },
      interceptors: { request: { use: () => 0 } },
    };
    constructor(_url: string) {
      net.servers += 1;
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      server = this;
    }
    private pending(): Promise<unknown> {
      return new Promise((_resolve, reject) => {
        const req = { reject };
        this.mine.add(req);
        net.inflight.add(req);
      });
    }
    accounts() {
      return { accountId: () => ({ call: () => this.pending() }) };
    }
    operations() {
      const builder = { forAccount: () => builder, order: () => builder, limit: () => builder };
      return Object.assign(builder, { call: () => this.pending() });
    }
  }
  let server: FakeHorizonServer;

  return { ...actual, Horizon: { ...actual.Horizon, Server: FakeHorizonServer } };
});

import { AccountSignerEditor } from '../components/AccountSignerEditor';
import { AssetBadge } from '../components/AssetBadge';
import { BalanceCard } from '../components/BalanceCard';
import { CopyButton } from '../primitives/CopyButton';
import { SignerProgressTracker } from '../components/SignerProgressTracker';
import { ConfirmTransactionModal } from '../components/ConfirmTransactionModal';
import { QRPaymentRequest } from '../components/QRPaymentRequest';
import { SorobanContractUI } from '../components/SorobanContractUI';
import { TransactionHistory } from '../components/TransactionHistory';

const account = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const contractId = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ';

const widgets: Array<{ name: string; element: React.ReactElement; requests: boolean }> = [
  { name: 'BalanceCard', element: <BalanceCard publicKey={account} />, requests: true },
  {
    name: 'TransactionHistory',
    element: <TransactionHistory publicKey={account} />,
    requests: true,
  },
  { name: 'AssetBadge', element: <AssetBadge assetCode="USDC" issuer={issuer} />, requests: false },
  {
    name: 'QRPaymentRequest',
    element: <QRPaymentRequest destination={account} amount="10" />,
    requests: false,
  },
  {
    name: 'SorobanContractUI',
    element: <SorobanContractUI contractId={contractId} />,
    requests: false,
  },
  {
    name: 'AccountSignerEditor',
    element: (
      <AccountSignerEditor
        currentSigners={[{ key: issuer, weight: 1 }]}
        currentThresholds={{ masterWeight: 1, lowThreshold: 0, medThreshold: 1, highThreshold: 1 }}
        onSubmit={() => undefined}
      />
    ),
    requests: false,
  },
  {
    name: 'ConfirmTransactionModal',
    element: (
      <ConfirmTransactionModal
        isOpen
        xdr="not-valid-xdr"
        network="testnet"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />
    ),
    requests: false,
  },
  {
    name: 'SignerProgressTracker',
    element: (
      <SignerProgressTracker
        xdr="not-valid-xdr"
        network="testnet"
        signers={[{ key: issuer, weight: 1 }]}
        requiredWeight={1}
      />
    ),
    requests: false,
  },
];

describe('React.StrictMode double-invocation (#141)', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    net.servers = 0;
    net.inflight.clear();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  describe.each(widgets)('$name', ({ element, requests }) => {
    it('mounts and unmounts under StrictMode without console warnings or errors', async () => {
      const { container, unmount } = render(<StrictMode>{element}</StrictMode>);
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.firstElementChild).not.toBeNull();

      await act(async () => {
        unmount();
      });
      // Covers React 18 deprecations (e.g. ReactDOM.render, findDOMNode, string refs),
      // act() warnings and state updates on unmounted components.
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('leaves no active Horizon requests after unmount', async () => {
      const { unmount } = render(<StrictMode>{element}</StrictMode>);
      await act(async () => {
        await Promise.resolve();
      });

      if (requests) {
        // StrictMode creates two servers (mount, cleanup, re-mount) but only the
        // surviving effect may keep a request in flight.
        expect(net.servers).toBeGreaterThanOrEqual(2);
        expect(net.inflight.size).toBe(1);
      } else {
        expect(net.inflight.size).toBe(0);
      }

      await act(async () => {
        unmount();
      });
      expect(net.inflight.size).toBe(0);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('leaves no timers behind after unmount', async () => {
      vi.useFakeTimers();
      try {
        const { unmount } = render(<StrictMode>{element}</StrictMode>);
        await act(async () => {
          unmount();
        });
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('keeps the loading state coherent after the StrictMode effect replay', async () => {
    render(
      <StrictMode>
        <BalanceCard publicKey={account} />
      </StrictMode>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    // The cancelled first request must not surface an error or clear loading.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Loading balances...')).toBeTruthy();
  });

  it('does not leak the CopyButton reset timer when unmounted mid-countdown', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      const { unmount } = render(
        <StrictMode>
          <CopyButton value={account} />
        </StrictMode>,
      );
      const btn = screen.getByRole('button', { name: 'Copy to clipboard' });
      await act(async () => {
        btn.click();
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      await act(async () => {
        unmount();
      });
      expect(vi.getTimerCount()).toBe(0);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
