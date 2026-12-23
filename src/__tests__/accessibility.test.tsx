import React from 'react';
import { describe, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';
import { expectAccessible } from './a11y';

export { expectAccessible } from './a11y';

const mocks = vi.hoisted(() => ({
  accountCall: vi.fn(),
  operationsCall: vi.fn(),
  simulateTransaction: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        accounts() {
          return {
            accountId: () => ({
              call: mocks.accountCall,
            }),
          };
        }
        operations() {
          return {
            forAccount: () => ({
              order: () => ({
                limit: () => ({
                  call: mocks.operationsCall,
                }),
              }),
            }),
          };
        }
      },
    },
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        simulateTransaction(tx: unknown) {
          return mocks.simulateTransaction(tx);
        }
      },
    },
  };
});

import { BalanceCard } from '../components/BalanceCard';
import { TransactionHistory } from '../components/TransactionHistory';
import { QRPaymentRequest } from '../components/QRPaymentRequest';
import { AssetBadge } from '../components/AssetBadge';
import { SorobanContractUI } from '../components/SorobanContractUI';

const validKey = Keypair.random().publicKey();
const validIssuer = Keypair.random().publicKey();
const validCounterparty = Keypair.random().publicKey();
const validContractId = StrKey.encodeContract(Buffer.alloc(32, 7));

type ThemeMode = 'light' | 'dark';
const THEMES: ThemeMode[] = ['light', 'dark'];

function renderWithTheme(ui: React.ReactElement, theme: ThemeMode) {
  return render(
    theme === 'dark' ? (
      <div data-loom-theme="dark">{ui}</div>
    ) : (
      <div data-loom-theme="light">{ui}</div>
    ),
  );
}

describe.each(THEMES)('Accessibility (WCAG 2.2 AA) — %s theme', (theme) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('BalanceCard', () => {
    it('passes in loading state', async () => {
      mocks.accountCall.mockReturnValueOnce(new Promise(() => {}));
      const { container } = renderWithTheme(<BalanceCard publicKey={validKey} />, theme);
      await screen.findByText('Loading balances...');
      await expectAccessible(container);
    });

    it('passes in error state', async () => {
      const { container } = renderWithTheme(<BalanceCard publicKey="INVALID_KEY" />, theme);
      await screen.findByRole('alert');
      await expectAccessible(container);
    });

    it('passes in empty state', async () => {
      mocks.accountCall.mockResolvedValueOnce({ balances: [] });
      const { container } = renderWithTheme(<BalanceCard publicKey={validKey} />, theme);
      await screen.findByText('No balances found.');
      await expectAccessible(container);
    });

    it('passes in populated state', async () => {
      const account = {
        balances: [
          { asset_type: 'native', balance: '100.5000000' },
          {
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
            asset_issuer: validIssuer,
            balance: '42.0000000',
          },
          {
            asset_type: 'liquidity_pool_shares',
            liquidity_pool_id: 'pool1234567890',
            balance: '5.0000000',
          },
        ],
      };
      let resolveAccount!: (value: typeof account) => void;
      const accountResult = new Promise<typeof account>((resolve) => {
        resolveAccount = resolve;
      });
      mocks.accountCall.mockReturnValueOnce(accountResult);

      const { container } = renderWithTheme(<BalanceCard publicKey={validKey} />, theme);
      await act(async () => {
        resolveAccount(account);
        await accountResult;
      });
      expect(screen.getByText('USDC')).toBeTruthy();
      await expectAccessible(container);
    });
  });

  describe('TransactionHistory', () => {
    it('passes in loading state', async () => {
      mocks.operationsCall.mockReturnValueOnce(new Promise(() => {}));
      const { container } = renderWithTheme(<TransactionHistory publicKey={validKey} />, theme);
      await screen.findByText('Loading transaction history...');
      await expectAccessible(container);
    });

    it('passes in error state', async () => {
      const { container } = renderWithTheme(<TransactionHistory publicKey="INVALID_KEY" />, theme);
      await screen.findByRole('alert');
      await expectAccessible(container);
    });

    it('passes in empty state (no publicKey)', async () => {
      const { container } = renderWithTheme(<TransactionHistory publicKey="" />, theme);
      await screen.findByText('No public key provided');
      await expectAccessible(container);
    });

    it('passes in empty state (no transactions)', async () => {
      mocks.operationsCall.mockResolvedValueOnce({ records: [] });
      const { container } = renderWithTheme(<TransactionHistory publicKey={validKey} />, theme);
      await screen.findByText('No recent transactions found.');
      await expectAccessible(container);
    });

    it('passes in populated state', async () => {
      mocks.operationsCall.mockResolvedValueOnce({
        records: [
          {
            id: '1',
            created_at: '2026-01-15T12:00:00Z',
            type: 'payment',
            source_account: validCounterparty,
            from: validCounterparty,
            to: validKey,
            amount: '25.0000000',
            asset_type: 'native',
          },
          {
            id: '2',
            created_at: '2026-01-14T10:00:00Z',
            type: 'payment',
            source_account: validKey,
            from: validKey,
            to: validCounterparty,
            amount: '10.0000000',
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
          },
        ],
        next: vi.fn(),
      });
      const { container } = renderWithTheme(
        <TransactionHistory publicKey={validKey} limit={2} />,
        theme,
      );
      await screen.findByText('Receive');
      await expectAccessible(container);
    });
  });

  describe('QRPaymentRequest', () => {
    it('passes in error state', async () => {
      const { container } = renderWithTheme(<QRPaymentRequest destination="INVALID" />, theme);
      await screen.findByRole('alert');
      await expectAccessible(container);
    });

    it('passes in minimal (empty optional fields) state', async () => {
      const { container } = renderWithTheme(<QRPaymentRequest destination={validKey} />, theme);
      await screen.findByText('Destination');
      await expectAccessible(container);
    });

    it('passes in populated state', async () => {
      const { container } = renderWithTheme(
        <QRPaymentRequest
          destination={validKey}
          amount="50.25"
          assetCode="USDC"
          assetIssuer={validIssuer}
          memo="Invoice #42"
        />,
        theme,
      );
      await screen.findByText('Invoice #42');
      await expectAccessible(container);
    });
  });

  describe('AssetBadge', () => {
    it('passes for native XLM', async () => {
      const { container } = renderWithTheme(<AssetBadge assetCode="XLM" />, theme);
      await screen.findByText('Native');
      await expectAccessible(container);
    });

    it('passes for issued asset with fallback icon', async () => {
      const { container } = renderWithTheme(
        <AssetBadge assetCode="USDC" issuer={validIssuer} size="lg" />,
        theme,
      );
      await screen.findByText('USDC');
      await expectAccessible(container);
    });

    it('passes for issued asset with custom iconUrl', async () => {
      const { container } = renderWithTheme(
        <AssetBadge
          assetCode="USDC"
          issuer={validIssuer}
          iconUrl="https://example.com/usdc.png"
          size="sm"
        />,
        theme,
      );
      await screen.findByRole('img', { name: 'USDC' });
      await expectAccessible(container);
    });
  });

  describe('SorobanContractUI', () => {
    it('passes in invalid contract error state', async () => {
      const { container } = renderWithTheme(
        <SorobanContractUI contractId="INVALID_CONTRACT" />,
        theme,
      );
      await screen.findByRole('alert');
      await expectAccessible(container);
    });

    it('passes in initial (empty) state', async () => {
      const { container } = renderWithTheme(
        <SorobanContractUI contractId={validContractId} />,
        theme,
      );
      await screen.findByLabelText('Method Name');
      await expectAccessible(container);
    });

    it('passes in loading state', async () => {
      mocks.simulateTransaction.mockReturnValueOnce(new Promise(() => {}));
      const { container } = renderWithTheme(
        <SorobanContractUI contractId={validContractId} />,
        theme,
      );
      fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
      await screen.findByRole('button', { name: 'Simulating...' });
      await expectAccessible(container);
    });

    it('passes in simulation error state', async () => {
      mocks.simulateTransaction.mockResolvedValueOnce({
        id: 'err-1',
        latestLedger: 1200,
        error: 'HostError: Error(Contract, #1)',
      });
      const { container } = renderWithTheme(
        <SorobanContractUI contractId={validContractId} />,
        theme,
      );
      fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'fail' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
      await screen.findByRole('alert');
      await expectAccessible(container);
    });

    it('passes in populated (result) state', async () => {
      mocks.simulateTransaction.mockResolvedValueOnce({
        id: 'ok-1',
        latestLedger: 1200,
        minResourceFee: '100',
        transactionData: {},
        result: {
          retval: nativeToScVal(1000n, { type: 'i128' }),
          auth: [],
        },
      });
      const { container } = renderWithTheme(
        <SorobanContractUI contractId={validContractId} />,
        theme,
      );
      fireEvent.change(screen.getByLabelText('Method Name'), { target: { value: 'balance' } });
      fireEvent.click(screen.getByRole('button', { name: 'Simulate Invocation' }));
      await screen.findByText(/Simulation Success:/);
      await expectAccessible(container);
    });
  });
});
