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

  it('renders createContract, createContractV2, unknown function types, and plural sub-calls', () => {
    const createContractSub = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractHostFn(
        new xdr.CreateContractArgs({
          contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAsset(
            xdr.Asset.assetTypeNative(),
          ),
          executable: xdr.ContractExecutable.contractExecutableStellarAsset(),
        }),
      ),
      subInvocations: [],
    });

    const createContractV2Sub = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(
        new xdr.CreateContractArgsV2({
          contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAsset(
            xdr.Asset.assetTypeNative(),
          ),
          executable: xdr.ContractExecutable.contractExecutableStellarAsset(),
          constructorArgs: [xdr.ScVal.scvSymbol('init_arg')],
        }),
      ),
      subInvocations: [],
    });

    const rootEntry = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: Address.fromString(ROUTER_CONTRACT).toScAddress(),
            functionName: 'deploy_all',
            args: [],
          }),
        ),
        subInvocations: [createContractSub, createContractV2Sub],
      }),
    });

    render(<SorobanAuthTree entries={[rootEntry]} />);
    expect(screen.getByText('deploy_all')).toBeTruthy();
    expect(screen.getByText('2 sub-calls')).toBeTruthy();
    expect(screen.getByText('create_contract')).toBeTruthy();
    expect(screen.getByText('create_contract_v2')).toBeTruthy();
    expect(screen.getByText('init_arg')).toBeTruthy();
  });

  it('handles empty XDR string and invalid entry objects with alerts', () => {
    render(<SorobanAuthTree entries={['   ', {} as unknown as xdr.SorobanAuthorizationEntry]} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Authorization entry XDR string is empty');
    expect(alert.textContent).toContain('Invalid SorobanAuthorizationEntry object');
  });

  it('supports toggle buttons and full keyboard navigation (ArrowRight, ArrowLeft, ArrowDown, ArrowUp, Enter, Space)', () => {
    const entry = buildNestedAuthEntry();
    render(<SorobanAuthTree entries={[entry]} />);

    const items = screen.getAllByRole('treeitem');
    const entryItem = items[0]!;
    const swapItem = items[1]!;
    const leafItem = items[2]!;

    // ArrowRight on expanded item focuses next item
    entryItem.focus();
    fireEvent.keyDown(entryItem, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(swapItem);

    // ArrowDown / ArrowUp
    fireEvent.keyDown(swapItem, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(leafItem);
    fireEvent.keyDown(leafItem, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(swapItem);

    // ArrowLeft on leaf focuses parent
    leafItem.focus();
    fireEvent.keyDown(leafItem, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(swapItem);

    // Enter / Space toggle
    fireEvent.keyDown(swapItem, { key: 'Enter' });
    expect(swapItem.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(swapItem, { key: ' ' });
    expect(swapItem.getAttribute('aria-expanded')).toBe('true');

    // Toggle button click on entry and invocation
    fireEvent.click(screen.getByRole('button', { name: /Collapse swap sub-invocations/i }));
    expect(swapItem.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /Collapse authorization entry 1/i }));
    expect(entryItem.getAttribute('aria-expanded')).toBe('false');
  });
});
