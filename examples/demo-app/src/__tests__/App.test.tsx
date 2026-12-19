import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

vi.mock('astral-loom-widgets', () => ({
  AssetBadge: () => <div data-testid="asset-badge" />,
  BalanceCard: () => <div data-testid="balance-card" />,
  QRPaymentRequest: () => <div data-testid="qr-request" />,
  SorobanContractUI: ({
    className,
    contractId,
    initialArgs = '',
    initialMethod = '',
  }: {
    className?: string;
    contractId: string;
    initialArgs?: string;
    initialMethod?: string;
  }) => (
    <div data-testid={className === 'sandbox-widget' ? 'sandbox-widget' : 'showcase-widget'}>
      <output data-testid="sandbox-widget-contract">{contractId}</output>
      <output data-testid="sandbox-widget-method">{initialMethod}</output>
      <output data-testid="sandbox-widget-args">{initialArgs}</output>
    </div>
  ),
  TransactionHistory: () => <div data-testid="transaction-history" />,
}));

afterEach(() => {
  cleanup();
});

describe('demo app Soroban sandbox', () => {
  it('prefills the verified XLM SAC ID and method arguments when a preset is selected', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Native XLM · balance(address)' }));

    expect(screen.getByLabelText('Custom Soroban contract ID')).toHaveValue(
      'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
    );
    const sandboxWidget = screen.getByTestId('sandbox-widget');
    expect(within(sandboxWidget).getByTestId('sandbox-widget-contract')).toHaveTextContent(
      'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
    );
    expect(within(sandboxWidget).getByTestId('sandbox-widget-method')).toHaveTextContent('balance');
    expect(within(sandboxWidget).getByTestId('sandbox-widget-args')).toHaveTextContent(
      '"address:GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST"',
    );
    expect(
      within(screen.getByRole('region', { name: 'Soroban Sandbox' })).getByText(/preset loaded/),
    ).toBeInTheDocument();
  });

  it('allows keyboard theme switching and editing a custom contract ID', async () => {
    const user = userEvent.setup();
    render(<App />);

    const themeButton = screen.getByRole('button', { name: 'Switch to light theme' });
    themeButton.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument();
    expect(document.querySelector('[data-loom-theme="light"]')).not.toBeNull();

    const contractInput = screen.getByLabelText('Custom Soroban contract ID');
    await user.clear(contractInput);
    await user.type(contractInput, 'Ccustom-contract');
    expect(contractInput).toHaveValue('Ccustom-contract');
  });

  it('explains read-only simulation and typed argument formats', () => {
    render(<App />);

    expect(screen.getByRole('note')).toHaveTextContent('do not submit a transaction or charge gas');
    expect(screen.getByRole('heading', { name: 'Typed argument syntax' })).toBeInTheDocument();
    expect(screen.getByText(/"i128:1000"/)).toBeInTheDocument();
    expect(screen.getByText(/"symbol:transfer"/)).toBeInTheDocument();
  });
});
