import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock('astral-loom-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('astral-loom-kit')>();
  return {
    ...actual,
    FreighterAdapter: class {
      connect = connect;
    },
    AlbedoAdapter: class {
      connect = connect;
    },
    XBullAdapter: class {
      connect = connect;
    },
  };
});

vi.mock('astral-loom-widgets', () => ({
  BalanceCard: ({ publicKey }: { publicKey: string }) => (
    <div data-testid="balance-card" data-public-key={publicKey} />
  ),
  QRPaymentRequest: ({ destination }: { destination: string }) => (
    <div data-testid="qr-request" data-destination={destination} />
  ),
  SorobanContractUI: ({ contractId }: { contractId: string }) => (
    <div data-testid="contract-ui" data-contract-id={contractId} />
  ),
  TransactionHistory: ({ publicKey }: { publicKey: string }) => (
    <div data-testid="transaction-history" data-public-key={publicKey} />
  ),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('kit plus widgets starter', () => {
  it('renders the wallet-driven widgets and supports keyboard theme switching', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('balance-card')).toHaveAttribute(
      'data-public-key',
      'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST',
    );
    expect(screen.getByTestId('qr-request')).toHaveAttribute(
      'data-destination',
      'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST',
    );
    expect(screen.getByTestId('contract-ui')).toBeInTheDocument();
    expect(screen.getByTestId('transaction-history')).toBeInTheDocument();

    const themeButton = screen.getByRole('button', { name: 'Switch to dark theme' });
    themeButton.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(document.querySelector('[data-loom-theme="dark"]')).not.toBeNull();
  });

  it('connects a wallet and displays errors mapped by the kit', async () => {
    const user = userEvent.setup();
    connect.mockRejectedValueOnce(new Error('Freighter is not installed or not available.'));
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Connect Freighter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('WALLET_NOT_INSTALLED');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Freighter is not installed or not available.',
    );

    await user.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('passes the connected address to the balance, history, and payment widgets', async () => {
    const user = userEvent.setup();
    const connectedAddress = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
    connect.mockResolvedValueOnce(connectedAddress);
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Connect Albedo' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      `Connected to Albedo: ${connectedAddress}`,
    );
    expect(screen.getByTestId('balance-card')).toHaveAttribute('data-public-key', connectedAddress);
    expect(screen.getByTestId('transaction-history')).toHaveAttribute(
      'data-public-key',
      connectedAddress,
    );
    expect(screen.getByTestId('qr-request')).toHaveAttribute('data-destination', connectedAddress);
  });
});
