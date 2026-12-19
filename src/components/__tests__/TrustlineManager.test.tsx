import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  horizonUrl: '',
  callMock: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor(url: string) {
          state.horizonUrl = url;
        }
        accounts() {
          return {
            accountId: () => ({
              call: state.callMock,
            }),
          };
        }
      },
    },
  };
});

import { TrustlineManager, type TrustlineItem } from '../TrustlineManager';

const ACCOUNT_KEY = Keypair.random().publicKey();
const ISSUER_A = Keypair.random().publicKey();
const ISSUER_B = Keypair.random().publicKey();
const ISSUER_C = Keypair.random().publicKey();

describe('TrustlineManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders controlled trustlines with AssetBadge, balance, limit, and auth status', () => {
    const trustlines: TrustlineItem[] = [
      {
        assetCode: 'USDC',
        assetIssuer: ISSUER_A,
        balance: '125.5000000',
        limit: '10000.0000000',
        isAuthorized: true,
      },
      {
        assetCode: 'EURC',
        assetIssuer: ISSUER_B,
        balance: '0.0000000',
        limit: '5000.0000000',
        isAuthorized: false,
        isAuthorizedToMaintainLiabilities: true,
      },
      {
        assetCode: 'TEST',
        assetIssuer: ISSUER_C,
        balance: '0.0000000',
        limit: '1000.0000000',
        isAuthorized: false,
        isClawbackEnabled: true,
      },
    ];

    render(<TrustlineManager trustlines={trustlines} />);

    expect(state.callMock).not.toHaveBeenCalled();
    expect(screen.getByText('Trustlines (3)')).toBeTruthy();
    expect(screen.getByText('USDC')).toBeTruthy();
    expect(screen.getByText('125.5000000')).toBeTruthy();
    expect(screen.getByText('10000.0000000')).toBeTruthy();
    expect(screen.getByText('Authorized')).toBeTruthy();
    expect(screen.getByText('Maintain Liabilities')).toBeTruthy();
    expect(screen.getByText('Unauthorized')).toBeTruthy();
    expect(screen.getByText('Clawback')).toBeTruthy();
    expect(screen.getByText(/\+0\.5 XLM/)).toBeTruthy();
  });

  it('disables Remove with clear explanation when balance > 0 or liabilities > 0', () => {
    const onRemove = vi.fn();
    const trustlines: TrustlineItem[] = [
      {
        assetCode: 'USDC',
        assetIssuer: ISSUER_A,
        balance: '10.0000000',
        limit: '1000.0000000',
      },
      {
        assetCode: 'EURC',
        assetIssuer: ISSUER_B,
        balance: '0.0000000',
        limit: '1000.0000000',
        buyingLiabilities: '2.5000000',
      },
      {
        assetCode: 'ZERO',
        assetIssuer: ISSUER_C,
        balance: '0.0000000',
        limit: '1000.0000000',
        buyingLiabilities: '0.0000000',
        sellingLiabilities: '0.0000000',
      },
    ];

    render(<TrustlineManager trustlines={trustlines} onRemoveTrustline={onRemove} />);

    const usdcRemove = screen.getByRole('button', {
      name: 'Remove USDC trustline',
    }) as HTMLButtonElement;
    expect(usdcRemove.disabled).toBe(true);
    expect(usdcRemove.title).toContain('balance must be 0');
    expect(screen.getByText(/balance must be 0 before removing/i)).toBeTruthy();

    const eurcRemove = screen.getByRole('button', {
      name: 'Remove EURC trustline',
    }) as HTMLButtonElement;
    expect(eurcRemove.disabled).toBe(true);
    expect(eurcRemove.title).toContain('open buying or selling liabilities');
    expect(screen.getByText(/open buying or selling liabilities must be cleared/i)).toBeTruthy();

    const zeroRemove = screen.getByRole('button', {
      name: 'Remove ZERO trustline',
    }) as HTMLButtonElement;
    expect(zeroRemove.disabled).toBe(false);
  });

  it('invokes onRemoveTrustline for zero-balance trustline and displays error on rejection', async () => {
    const onRemove = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Transaction rejected by wallet'));

    const trustlines: TrustlineItem[] = [
      {
        assetCode: 'ZERO',
        assetIssuer: ISSUER_A,
        balance: '0.0000000',
        limit: '1000.0000000',
      },
    ];

    render(<TrustlineManager trustlines={trustlines} onRemoveTrustline={onRemove} />);

    const removeBtn = screen.getByRole('button', { name: 'Remove ZERO trustline' });

    await act(async () => {
      fireEvent.click(removeBtn);
    });

    expect(onRemove).toHaveBeenCalledWith({ assetCode: 'ZERO', assetIssuer: ISSUER_A });
    expect(screen.queryByRole('alert')).toBeNull();

    await act(async () => {
      fireEvent.click(removeBtn);
    });

    expect(screen.getByRole('alert').textContent).toContain('Transaction rejected by wallet');
  });

  it('prevents adding native XLM, duplicate trustlines, and invalid inputs', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    const trustlines: TrustlineItem[] = [
      {
        assetCode: 'USDC',
        assetIssuer: ISSUER_A,
        balance: '0.0000000',
        limit: '1000.0000000',
      },
    ];

    render(<TrustlineManager trustlines={trustlines} onAddTrustline={onAdd} />);

    const codeInput = screen.getByLabelText('Asset Code');
    const issuerInput = screen.getByLabelText('Issuer Public Key');
    const limitInput = screen.getByLabelText('Limit (optional)');
    const submitBtn = screen.getByRole('button', { name: 'Add Trustline' });

    // Native XLM rejected
    fireEvent.change(codeInput, { target: { value: 'xlm' } });
    fireEvent.change(issuerInput, { target: { value: ISSUER_B } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert').textContent).toContain('Native XLM');
    expect(onAdd).not.toHaveBeenCalled();

    // Invalid issuer rejected
    fireEvent.change(codeInput, { target: { value: 'EURC' } });
    fireEvent.change(issuerInput, { target: { value: 'NOT_A_KEY' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert').textContent).toContain('valid 56-character');
    expect(onAdd).not.toHaveBeenCalled();

    // Duplicate trustline rejected (case-insensitive code)
    fireEvent.change(codeInput, { target: { value: 'usdc' } });
    fireEvent.change(issuerInput, { target: { value: ISSUER_A } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert').textContent).toContain('already exists');
    expect(onAdd).not.toHaveBeenCalled();

    // Invalid limit rejected
    fireEvent.change(codeInput, { target: { value: 'EURC' } });
    fireEvent.change(issuerInput, { target: { value: ISSUER_B } });
    fireEvent.change(limitInput, { target: { value: '-5' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert').textContent).toContain('positive number');
    expect(onAdd).not.toHaveBeenCalled();

    // Valid submission invokes callback and resets form
    fireEvent.change(limitInput, { target: { value: '5000' } });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(onAdd).toHaveBeenCalledWith({
      assetCode: 'EURC',
      assetIssuer: ISSUER_B,
      limit: '5000',
    });
    expect((codeInput as HTMLInputElement).value).toBe('');
    expect((issuerInput as HTMLInputElement).value).toBe('');
    expect((limitInput as HTMLInputElement).value).toBe('');
  });

  it('displays error when onAddTrustline rejects', async () => {
    const onAdd = vi.fn().mockRejectedValueOnce(new Error('Insufficient XLM reserve'));

    render(<TrustlineManager trustlines={[]} onAddTrustline={onAdd} />);

    fireEvent.change(screen.getByLabelText('Asset Code'), { target: { value: 'USDC' } });
    fireEvent.change(screen.getByLabelText('Issuer Public Key'), { target: { value: ISSUER_A } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add Trustline' }));
    });

    expect(screen.getByRole('alert').textContent).toContain('Insufficient XLM reserve');
  });

  it('fetches trustlines from Horizon and refreshes after adding', async () => {
    state.callMock
      .mockResolvedValueOnce({
        balances: [
          { asset_type: 'native', balance: '100.0000000' },
          {
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
            asset_issuer: ISSUER_A,
            balance: '0.0000000',
            limit: '10000.0000000',
            buying_liabilities: '0.0000000',
            selling_liabilities: '0.0000000',
            is_authorized: true,
          },
          {
            asset_type: 'liquidity_pool_shares',
            liquidity_pool_id: 'pool123',
            balance: '5.0000000',
          },
        ],
      })
      .mockResolvedValueOnce({
        balances: [
          { asset_type: 'native', balance: '99.5000000' },
          {
            asset_type: 'credit_alphanum4',
            asset_code: 'USDC',
            asset_issuer: ISSUER_A,
            balance: '0.0000000',
            limit: '10000.0000000',
            is_authorized: true,
          },
          {
            asset_type: 'credit_alphanum4',
            asset_code: 'EURC',
            asset_issuer: ISSUER_B,
            balance: '0.0000000',
            limit: '922337203685.4775807',
            is_authorized: true,
          },
        ],
      });

    const onAdd = vi.fn().mockResolvedValue(undefined);

    render(<TrustlineManager publicKey={ACCOUNT_KEY} network="testnet" onAddTrustline={onAdd} />);

    await waitFor(() => {
      expect(screen.getByText('USDC')).toBeTruthy();
    });
    expect(state.callMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Trustlines (1)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Asset Code'), { target: { value: 'EURC' } });
    fireEvent.change(screen.getByLabelText('Issuer Public Key'), { target: { value: ISSUER_B } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add Trustline' }));
    });

    await waitFor(() => {
      expect(screen.getByText('EURC')).toBeTruthy();
    });
    expect(state.callMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Trustlines (2)')).toBeTruthy();
  });

  it('shows accessible error when publicKey is missing or invalid in Horizon mode', () => {
    render(<TrustlineManager />);
    expect(screen.getByRole('alert').textContent).toContain('No Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();

    cleanup();
    render(<TrustlineManager publicKey="INVALID" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
    expect(state.callMock).not.toHaveBeenCalled();
  });
});
