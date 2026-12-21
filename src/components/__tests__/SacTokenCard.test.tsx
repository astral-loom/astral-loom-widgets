import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Asset, Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk';

const rpcState = vi.hoisted(() => ({
  rpcUrl: '',
  simulateTransaction: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    rpc: {
      ...actual.rpc,
      Server: class MockRpcServer {
        constructor(url: string) {
          rpcState.rpcUrl = url;
        }
        simulateTransaction(transaction: unknown) {
          return rpcState.simulateTransaction(transaction);
        }
      },
    },
  };
});

import { SacTokenCard, formatSacAmount } from '../SacTokenCard';

const contractId = StrKey.encodeContract(new Uint8Array(32).fill(7));
const accountAddress = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1)).publicKey();
const spenderAddress = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2)).publicKey();
const issuerAddress = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();

function simulationValue(value: string | number | bigint, type: string) {
  return {
    id: '1',
    latestLedger: 100,
    events: [],
    _parsed: true,
    transactionData: {},
    minResourceFee: '100',
    result: { retval: nativeToScVal(value, { type } as never), auth: [] },
  };
}

describe('SacTokenCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => cleanup());

  it('simulates SAC metadata, formats exact balance and allowance, and uses rpcUrl', async () => {
    rpcState.simulateTransaction
      .mockResolvedValueOnce(simulationValue('Dollar Token', 'string'))
      .mockResolvedValueOnce(simulationValue('USD', 'string'))
      .mockResolvedValueOnce(simulationValue(6, 'u32'))
      .mockResolvedValueOnce(simulationValue(123456789012345678901n, 'i128'))
      .mockResolvedValueOnce(simulationValue(99000000000000001n, 'i128'));

    render(
      <SacTokenCard
        contractId={contractId}
        accountAddress={accountAddress}
        spenderAddress={spenderAddress}
        rpcUrl="https://rpc.example"
      />,
    );

    expect(await screen.findByText('Dollar Token')).toBeTruthy();
    expect(screen.getByText('USD')).toBeTruthy();
    expect(screen.getByText('123456789012345.678901 USD')).toBeTruthy();
    expect(screen.getByText('99000000000.000001 USD')).toBeTruthy();
    expect(rpcState.rpcUrl).toBe('https://rpc.example');
    expect(rpcState.simulateTransaction).toHaveBeenCalledTimes(5);
  });

  it('derives native XLM SAC IDs for the selected network', async () => {
    rpcState.simulateTransaction
      .mockResolvedValueOnce(simulationValue('Lumens', 'string'))
      .mockResolvedValueOnce(simulationValue('XLM', 'string'))
      .mockResolvedValueOnce(simulationValue(7, 'u32'));

    const expectedId = Asset.native().contractId('Public Global Stellar Network ; September 2015');
    render(<SacTokenCard assetCode="XLM" network="mainnet" />);

    expect(await screen.findByText('Lumens')).toBeTruthy();
    expect(screen.getByText(new RegExp(expectedId))).toBeTruthy();
  });

  it('derives issued-asset SAC IDs from the asset code and issuer', async () => {
    rpcState.simulateTransaction
      .mockResolvedValueOnce(simulationValue('USD Coin', 'string'))
      .mockResolvedValueOnce(simulationValue('USDC', 'string'))
      .mockResolvedValueOnce(simulationValue(7, 'u32'));

    const expectedId = new Asset('USDC', issuerAddress).contractId(
      'Test SDF Network ; September 2015',
    );
    render(<SacTokenCard assetCode="USDC" assetIssuer={issuerAddress} />);

    expect(await screen.findByText('USD Coin')).toBeTruthy();
    expect(screen.getByText(new RegExp(expectedId))).toBeTruthy();
  });

  it('does not simulate invalid contract IDs and reports them accessibly', () => {
    render(<SacTokenCard contractId="not-a-contract" />);
    expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar Asset Contract ID');
    expect(rpcState.simulateTransaction).not.toHaveBeenCalled();
  });

  it('formats scaled values using exact integer arithmetic', () => {
    expect(formatSacAmount(123456789012345678901n, 6)).toBe('123456789012345.678901');
    expect(formatSacAmount(100000000n, 8)).toBe('1');
    expect(formatSacAmount(-12n, 3)).toBe('-0.012');
  });

  it('trims trailing fractional zeros with the maximum supported decimals', () => {
    expect(formatSacAmount(10n ** 255n, 255)).toBe('1');
  });
});
