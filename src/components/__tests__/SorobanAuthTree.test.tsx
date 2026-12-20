import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { SorobanAuthTree } from '../SorobanAuthTree';

const SIGNER_KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const ROUTER_CONTRACT = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';
const TOKEN_CONTRACT = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4';

function buildNestedAuthEntry(): xdr.SorobanAuthorizationEntry {
  const leafTransfer = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: Address.fromString(TOKEN_CONTRACT).toScAddress(),
        functionName: 'transfer',
        args: [
          Address.fromString(SIGNER_KEY).toScVal(),
          nativeToScVal(500000000000000000000n, { type: 'i128' }),
        ],
      }),
    ),
    subInvocations: [],
  });

  const routerSwap = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: Address.fromString(ROUTER_CONTRACT).toScAddress(),
        functionName: 'swap',
        args: [xdr.ScVal.scvSymbol('XLM'), xdr.ScVal.scvSymbol('USDC')],
      }),
    ),
    subInvocations: [leafTransfer],
  });

  const credentials = xdr.SorobanCredentials.sorobanCredentialsAddress(
    new xdr.SorobanAddressCredentials({
      address: Address.fromString(SIGNER_KEY).toScAddress(),
      nonce: xdr.Int64.fromString('987654321012345'),
      signatureExpirationLedger: 1234567,
      signature: xdr.ScVal.scvVoid(),
    }),
  );

  return new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: routerSwap,
  });
}

describe('SorobanAuthTree', () => {
  it('renders nested subInvocations, Address credentials, BigInt args, and keyboard expand/collapse', () => {
    const entry = buildNestedAuthEntry();
    const base64Entry = entry.toXDR('base64');

    render(<SorobanAuthTree entries={[base64Entry]} network="testnet" />);

    expect(screen.getByRole('tree')).toBeTruthy();
    expect(screen.getByText('Address')).toBeTruthy();
    expect(screen.getByText('testnet')).toBeTruthy();
    expect(screen.getByText('987654321012345')).toBeTruthy();
    expect(screen.getByText('1234567')).toBeTruthy();
    expect(screen.getByText('swap')).toBeTruthy();
    expect(screen.getByText('transfer')).toBeTruthy();
    expect(screen.getByText('500000000000000000000')).toBeTruthy();

    const treeItems = screen.getAllByRole('treeitem');
    const swapItem = treeItems.find((item) => item.textContent?.includes('swap'))!;
    expect(swapItem.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(swapItem, { key: 'ArrowLeft' });
    expect(swapItem.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('transfer')).toBeNull();

    fireEvent.keyDown(swapItem, { key: 'ArrowRight' });
    expect(swapItem.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('transfer')).toBeTruthy();
  });

  it('renders SourceAccount credentials from SDK objects', () => {
    const sourceEntry = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: Address.fromString(TOKEN_CONTRACT).toScAddress(),
            functionName: 'mint',
            args: [xdr.ScVal.scvU32(10)],
          }),
        ),
        subInvocations: [],
      }),
    });

    render(<SorobanAuthTree entries={[sourceEntry]} />);
    expect(screen.getByText('SourceAccount')).toBeTruthy();
    expect(screen.getByText('mint')).toBeTruthy();
  });

  it('handles malformed base64 auth entry XDR with an accessible error alert', () => {
    render(<SorobanAuthTree entries={['not-valid-base64-auth-xdr!!!']} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Entry #1');
  });

  it('renders empty state when entries array is empty', () => {
    render(<SorobanAuthTree entries={[]} />);
    expect(screen.getByText('No authorization entries')).toBeTruthy();
  });
});
