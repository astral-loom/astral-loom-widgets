import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Account, Keypair, MuxedAccount } from '@stellar/stellar-sdk';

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

import { PaymentForm, PaymentFormBalance } from '../PaymentForm';

const source = Keypair.random().publicKey();
const destination = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const muxedDestination = new MuxedAccount(new Account(destination, '0'), '42').accountId();

const xlmBalance: PaymentFormBalance[] = [{ asset_type: 'native', balance: '100.0000000' }];

function fillValidForm(amount = '10') {
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: destination } });
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: amount } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Send payment' }));
}

describe('PaymentForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.horizonUrl = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('computes reserve-aware Max for XLM and submits a normalised payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <PaymentForm
        sourcePublicKey={source}
        balances={xlmBalance}
        subentryCount={2}
        onSubmit={onSubmit}
      />,
    );

    // (2 base + 2 subentries) * 0.5 XLM reserve, so 100 - 2 = 98 spendable.
    expect(screen.getByText(/Available: 98 XLM/)).toBeTruthy();
    expect(screen.getByText(/keeps the 2 XLM minimum reserve/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: destination } });
    fireEvent.click(screen.getByRole('button', { name: 'Max' }));
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('98');

    submit();
    expect(await screen.findByText('Payment submitted.')).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledWith({
      sourcePublicKey: source,
      destination,
      amount: '98',
      asset: { code: 'XLM', isNative: true },
      network: 'testnet',
    });
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('');
  });

  it('blocks invalid destination, zero, negative, over-precise and over-balance amounts', () => {
    const onSubmit = vi.fn();
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit} />);

    submit();
    expect(screen.getByRole('alert').textContent).toContain('Enter a destination address.');
    expect(screen.getByRole('alert').textContent).toContain('Enter an amount.');

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'not-a-key' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10' } });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('valid Stellar address');

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: destination } });
    for (const bad of ['0', '-5', '1.12345678', 'abc']) {
      fireEvent.change(screen.getByLabelText('Amount'), { target: { value: bad } });
      submit();
      expect(screen.getByRole('alert').textContent).toMatch(/Amount must/);
    }

    // 100 XLM balance minus the 1 XLM base reserve leaves 99 spendable.
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '99.0000001' } });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('exceeds your spendable balance of 99');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('validates text memo byte length and sends a text memo', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit} />);
    fillValidForm();
    fireEvent.change(screen.getByLabelText('Memo type'), { target: { value: 'text' } });

    // 15 two-byte characters are 30 UTF-8 bytes, over the 28 byte limit.
    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: 'é'.repeat(15) } });
    expect(screen.getByText('30/28 bytes')).toBeTruthy();
    submit();
    expect(screen.getByRole('alert').textContent).toContain('cannot exceed 28 UTF-8 bytes');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: 'Invoice 42' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].memo).toEqual({ type: 'text', value: 'Invoice 42' });
  });

  it('validates id, hash and return memos', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit} />);
    fillValidForm();

    fireEvent.change(screen.getByLabelText('Memo type'), { target: { value: 'id' } });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('Enter a memo value');

    fireEvent.change(screen.getByLabelText('Memo'), {
      target: { value: '18446744073709551616' },
    });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('unsigned 64-bit integer');

    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: '12345' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].memo).toEqual({ type: 'id', value: '12345' });

    cleanup();
    const onSubmit2 = vi.fn().mockResolvedValue(undefined);
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit2} />);
    fillValidForm();
    fireEvent.change(screen.getByLabelText('Memo type'), { target: { value: 'hash' } });
    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: 'xyz' } });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('64 hex characters');

    const hash = 'AB'.repeat(32);
    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: `0x${hash}` } });
    submit();
    await waitFor(() => expect(onSubmit2).toHaveBeenCalledTimes(1));
    expect(onSubmit2.mock.calls[0][0].memo).toEqual({
      type: 'hash',
      value: hash.toLowerCase(),
    });
  });

  it('accepts a muxed destination and rejects a memo alongside it', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Destination'), {
      target: { value: muxedDestination },
    });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Memo type'), { target: { value: 'text' } });
    fireEvent.change(screen.getByLabelText('Memo'), { target: { value: 'hi' } });
    submit();
    expect(screen.getByRole('alert').textContent).toContain('muxed (M...) destination');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Memo type'), { target: { value: 'none' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].destination).toBe(muxedDestination);
    expect(onSubmit.mock.calls[0][0].memo).toBeUndefined();
  });

  it('supports issued assets with selling liabilities and defaultAsset', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const balances: PaymentFormBalance[] = [
      { asset_type: 'native', balance: '50.0000000' },
      {
        asset_type: 'credit_alphanum4',
        asset_code: 'USDC',
        asset_issuer: issuer,
        balance: '42.0000000',
        selling_liabilities: '2.0000000',
      },
      { asset_type: 'liquidity_pool_shares', balance: '5.0000000' },
    ];
    render(
      <PaymentForm
        sourcePublicKey={source}
        balances={balances}
        defaultAsset={{ code: 'USDC', issuer }}
        network="mainnet"
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText(/Available: 40 USDC/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: destination } });
    fireEvent.click(screen.getByRole('button', { name: 'Max' }));
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('40');

    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      amount: '40',
      asset: { code: 'USDC', issuer, isNative: false },
      network: 'mainnet',
    });
  });

  it('disables controls while submission is pending and surfaces rejections', async () => {
    let rejectSubmit!: (err: Error) => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSubmit = reject;
        }),
    );
    render(<PaymentForm sourcePublicKey={source} balances={xlmBalance} onSubmit={onSubmit} />);
    fillValidForm();
    submit();

    expect(screen.getByRole('button', { name: 'Sending...' })).toBeTruthy();
    expect((screen.getByLabelText('Destination') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Amount') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Submitting payment...')).toBeTruthy();

    rejectSubmit(new Error('Horizon rejected the transaction'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Horizon rejected the transaction');
    await waitFor(() =>
      expect((screen.getByLabelText('Amount') as HTMLInputElement).disabled).toBe(false),
    );
  });

  it('auto-fetches balances and reserve data from Horizon', async () => {
    state.callMock.mockResolvedValueOnce({
      balances: [{ asset_type: 'native', balance: '10.0000000', selling_liabilities: '0' }],
      subentry_count: 4,
      num_sponsoring: 1,
      num_sponsored: 1,
    });
    const onSubmit = vi.fn();
    render(<PaymentForm sourcePublicKey={source} onSubmit={onSubmit} />);

    expect(screen.getByText('Loading balances...')).toBeTruthy();
    // Reserve units: 2 + 4 + 1 - 1 = 6, at 0.5 XLM each that is 3 XLM held back.
    expect(await screen.findByText(/Available: 7 XLM/)).toBeTruthy();
    expect(state.horizonUrl).toBe('https://horizon-testnet.stellar.org');
  });

  it('shows Horizon fetch errors in an alert and still allows submitting', async () => {
    state.callMock.mockRejectedValueOnce(new Error('Horizon unavailable'));
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PaymentForm sourcePublicKey={source} onSubmit={onSubmit} />);

    expect((await screen.findByRole('alert')).textContent).toContain('Horizon unavailable');
    expect(screen.getByText('Balance unavailable.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Max' }) as HTMLButtonElement).disabled).toBe(true);

    fillValidForm('3');
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it('does not call Horizon for an invalid source key and honours disabled', () => {
    const onSubmit = vi.fn();
    render(<PaymentForm sourcePublicKey="INVALID" onSubmit={onSubmit} />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid source public key.');
    expect(state.callMock).not.toHaveBeenCalled();

    cleanup();
    render(
      <PaymentForm sourcePublicKey={source} balances={xlmBalance} disabled onSubmit={onSubmit} />,
    );
    expect((screen.getByLabelText('Destination') as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Send payment' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
