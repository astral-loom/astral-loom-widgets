import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Account, Asset, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { STELLAR_KEYS } from '../../test-utils/stellar-mocks';
import { Sep7UriPreview } from '../Sep7UriPreview';

const ACCOUNT = STELLAR_KEYS.testnet.account;
const DESTINATION = STELLAR_KEYS.testnet.counterparty;
const ISSUER = STELLAR_KEYS.testnet.issuer;

afterEach(cleanup);

function payUri(params: Record<string, string> = {}): string {
  const query = new URLSearchParams({ destination: DESTINATION, ...params });
  return `web+stellar:pay?${query.toString()}`;
}

function txUri(params: Record<string, string> = {}): string {
  const tx = new TransactionBuilder(new Account(ACCOUNT, '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({ destination: DESTINATION, asset: Asset.native(), amount: '10' }),
    )
    .setTimeout(0)
    .build();
  const query = new URLSearchParams({ xdr: tx.toXDR(), ...params });
  return `web+stellar:tx?${query.toString()}`;
}

describe('Sep7UriPreview', () => {
  it('decodes a pay link and flags it as unsigned', () => {
    render(
      <Sep7UriPreview
        uri={payUri({ amount: '12.5', memo: 'hello', msg: 'Thanks for the coffee' })}
        network="mainnet"
      />,
    );
    expect(screen.getByText('Review payment request')).toBeTruthy();
    expect(screen.getByText(DESTINATION)).toBeTruthy();
    expect(screen.getByText('12.5')).toBeTruthy();
    expect(screen.getByText('Thanks for the coffee')).toBeTruthy();
    expect(screen.getByText('Unsigned request')).toBeTruthy();
  });

  it('shows the asset badge details for a non-native asset', () => {
    render(<Sep7UriPreview uri={payUri({ asset_code: 'USDC', asset_issuer: ISSUER })} />);
    expect(screen.getByText(ISSUER)).toBeTruthy();
    expect(screen.getByText(/USDC/)).toBeTruthy();
  });

  it('marks a link with an origin domain and signature as signed', () => {
    render(
      <Sep7UriPreview uri={payUri({ origin_domain: 'example.com', signature: 'c2lnbmF0dXJl' })} />,
    );
    expect(screen.getByText('Signed request')).toBeTruthy();
    expect(screen.queryByText('Unsigned request')).toBeNull();
    expect(screen.getByText('example.com')).toBeTruthy();
  });

  it('decodes a tx link', () => {
    render(
      <Sep7UriPreview uri={txUri({ network_passphrase: Networks.TESTNET })} network="testnet" />,
    );
    expect(screen.getByText('Review transaction request')).toBeTruthy();
    expect(screen.getByText(ACCOUNT)).toBeTruthy();
    expect(screen.getByText('1 operation: payment')).toBeTruthy();
    expect(screen.getByText('0.00001 XLM')).toBeTruthy();
    expect(screen.queryByText('Network mismatch')).toBeNull();
  });

  it('flags a network passphrase mismatch', () => {
    render(
      <Sep7UriPreview uri={txUri({ network_passphrase: Networks.TESTNET })} network="mainnet" />,
    );
    expect(screen.getByText('Network mismatch')).toBeTruthy();
  });

  it('treats a missing passphrase as the public network', () => {
    render(<Sep7UriPreview uri={payUri()} network="testnet" />);
    expect(screen.getByText('Network mismatch')).toBeTruthy();
  });

  it.each([
    ['https://example.com/pay', /not a web\+stellar/],
    ['web+stellar:swap?x=1', /Only web\+stellar:pay and web\+stellar:tx/],
    ['web+stellar:pay?amount=5', /no destination/],
    [`web+stellar:pay?destination=GNOTAKEY`, /not a valid Stellar account/],
    [`web+stellar:pay?destination=${DESTINATION}&amount=-1`, /not a valid positive/],
    [`web+stellar:pay?destination=${DESTINATION}&origin_domain=not_a_domain`, /origin_domain/],
    ['web+stellar:tx?xdr=AAAA', /could not be decoded/],
    ['web+stellar:tx', /no transaction XDR/],
  ])('renders an error alert for %s', (uri, expected) => {
    render(<Sep7UriPreview uri={uri} />);
    expect(screen.getByRole('alert').textContent).toMatch(expected);
  });

  it('renders untrusted text as text, never as markup', () => {
    const { container } = render(
      <Sep7UriPreview uri={payUri({ msg: '<img src=x onerror=alert(1)>' })} />,
    );
    expect(container.querySelector('img')).toBeNull();
  });

  it('calls onApprove with the decoded request and onReject on reject', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    render(
      <Sep7UriPreview uri={payUri({ amount: '3' })} onApprove={onApprove} onReject={onReject} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onApprove).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'pay', destination: DESTINATION, amount: '3' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onReject).toHaveBeenCalledTimes(1);
  });

  it('validates memo types, memo lengths, numeric IDs, and issued asset fields', () => {
    const cases: Array<[string, RegExp]> = [
      [payUri({ memo: 'hi', memo_type: 'MEMO_BOGUS' }), /memo type must be/i],
      [payUri({ memo: 'a'.repeat(29), memo_type: 'MEMO_TEXT' }), /longer than 28 bytes/i],
      [payUri({ memo: 'not-a-number', memo_type: 'MEMO_ID' }), /unsigned 64-bit/i],
      [
        payUri({ asset_code: 'BAD_ASSET_CODE_TOO_LONG', asset_issuer: ISSUER }),
        /asset code is not valid/i,
      ],
      [payUri({ asset_code: 'USDC' }), /asset issuer is missing/i],
    ];
    for (const [uri, expected] of cases) {
      const { unmount } = render(<Sep7UriPreview uri={uri} />);
      expect(screen.getByRole('alert').textContent).toMatch(expected);
      unmount();
    }
  });

  it('renders fee-bump transactions, bounded time ranges, callback, unknown networks, and error dismissal', () => {
    const innerTx = new TransactionBuilder(new Account(ACCOUNT, '1'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({ destination: DESTINATION, asset: Asset.native(), amount: '5' }),
      )
      .addOperation(
        Operation.payment({ destination: DESTINATION, asset: Asset.native(), amount: '2' }),
      )
      .setTimebounds(1700000000, 1800000000)
      .build();
    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      ISSUER,
      '200',
      innerTx,
      Networks.TESTNET,
    );
    const uri = `web+stellar:tx?${new URLSearchParams({
      xdr: feeBump.toXDR(),
      network_passphrase: Networks.TESTNET,
      callback: 'url:https://callback.example/submit',
    }).toString()}`;

    render(<Sep7UriPreview uri={uri} network="testnet" />);
    expect(screen.getByText('Fee source')).toBeTruthy();
    expect(screen.getByText('2 operations: payment, payment')).toBeTruthy();
    expect(screen.getByText('Yes, this wraps another transaction')).toBeTruthy();
    expect(screen.getByText(/Valid from 2023-11-14/)).toBeTruthy();
    expect(screen.getByText('url:https://callback.example/submit')).toBeTruthy();

    cleanup();

    render(
      <Sep7UriPreview
        uri={payUri({ network_passphrase: 'Custom Private Network ; 2026' })}
        network="testnet"
      />,
    );
    expect(screen.getByText('an unknown network')).toBeTruthy();

    cleanup();

    const onReject = vi.fn();
    render(<Sep7UriPreview uri="https://invalid.example" onReject={onReject} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onReject).toHaveBeenCalledTimes(1);
  });
});
