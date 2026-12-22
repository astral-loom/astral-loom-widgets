import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  Account,
  Address,
  Asset,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  xdr,
  type rpc,
} from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, SIMULATION_SOURCE_ACCOUNT } from '../../network';
import { TransactionSimulatorCard } from '../TransactionSimulatorCard';

function buildValidTestnetXdr(): string {
  const account = new Account(SIMULATION_SOURCE_ACCOUNT, '100');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: NETWORK_PRESETS.testnet.networkPassphrase,
  })
    .addOperation(
      Operation.payment({
        destination: SIMULATION_SOURCE_ACCOUNT,
        asset: Asset.native(),
        amount: '1',
      }),
    )
    .setTimeout(30)
    .build();
  return tx.toXDR();
}

describe('TransactionSimulatorCard', () => {
  it('rejects malformed XDR locally without calling Soroban RPC', () => {
    const simulateTransaction = vi.fn();
    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr="INVALID_XDR_PAYLOAD"
        rpcServer={{ simulateTransaction }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Malformed TransactionEnvelope XDR/i)).toBeTruthy();
    expect(simulateTransaction).not.toHaveBeenCalled();
  });

  it('renders success panel with decoded return value, minResourceFee, and fires onSimulationSuccess', async () => {
    const retval = nativeToScVal(42000000n, { type: 'i128' });
    const mockSuccess = {
      id: 'sim-1',
      latestLedger: 500000,
      minResourceFee: '125000',
      events: [],
      result: {
        auth: [],
        retval,
      },
      transactionData: {} as rpc.Api.SimulateTransactionSuccessResponse['transactionData'],
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse;

    const simulateTransaction = vi.fn().mockResolvedValue(mockSuccess);
    const onSimulationSuccess = vi.fn();

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
        onSimulationSuccess={onSimulationSuccess}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));

    await waitFor(() => {
      expect(screen.getByText('Simulation Succeeded')).toBeTruthy();
    });

    expect(onSimulationSuccess).toHaveBeenCalledWith(mockSuccess);
    expect(screen.getByText(/0\.0125000 XLM/)).toBeTruthy();
    expect(screen.getByText('42000000')).toBeTruthy();
  });

  it('renders restore warning panel when simulation returns isSimulationRestore', async () => {
    const mockRestore = {
      id: 'sim-2',
      latestLedger: 500001,
      minResourceFee: '100000',
      events: [],
      restorePreamble: {
        minResourceFee: '3500000',
        transactionData: {
          build: () => ({
            resources: () => ({
              footprint: () => ({
                readOnly: () => [{}],
                readWrite: () => [{}, {}],
              }),
            }),
          }),
        },
      },
      transactionData: {} as rpc.Api.SimulateTransactionRestoreResponse['transactionData'],
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionRestoreResponse;

    const simulateTransaction = vi.fn().mockResolvedValue(mockRestore);

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));

    await waitFor(() => {
      expect(screen.getByText('Archived Soroban State Detected')).toBeTruthy();
    });
    expect(screen.getByText('0.3500000 XLM')).toBeTruthy();
    expect(screen.getByText('3 archived ledger entries')).toBeTruthy();
  });

  it('renders error panel when simulation returns isSimulationError', async () => {
    const mockError = {
      id: 'sim-3',
      latestLedger: 500002,
      error: 'HostError: Error(Contract, #7) — insufficient allowance',
      events: [],
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionErrorResponse;

    const simulateTransaction = vi.fn().mockResolvedValue(mockError);

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));

    await waitFor(() => {
      expect(screen.getByText('Simulation Failed')).toBeTruthy();
    });
    expect(screen.getByText(/insufficient allowance/i)).toBeTruthy();
  });

  it('prevents stale state updates if unmounted while simulation is in flight', async () => {
    let resolveSim!: (val: unknown) => void;
    const simulateTransaction = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSim = resolve;
        }),
    );
    const onSimulationSuccess = vi.fn();

    const { unmount } = render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
        onSimulationSuccess={onSimulationSuccess}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));
    unmount();

    resolveSim({
      id: 'sim-4',
      latestLedger: 500003,
      minResourceFee: '100',
      events: [],
      result: { auth: [], retval: xdr.ScVal.scvVoid() },
      transactionData: {},
      _parsed: true,
    });

    await Promise.resolve();
    expect(onSimulationSuccess).not.toHaveBeenCalled();
  });

  it('validates empty XDR input, updates via textarea, and clears state with Clear button', () => {
    const simulateTransaction = vi.fn();
    render(<TransactionSimulatorCard network="testnet" rpcServer={{ simulateTransaction }} />);

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));
    expect(screen.getByRole('alert').textContent).toContain('Please paste a base64-encoded');
    expect(simulateTransaction).not.toHaveBeenCalled();

    const textarea = screen.getByLabelText(/Transaction Envelope XDR/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'AAAA' } });
    expect(textarea.value).toBe('AAAA');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(textarea.value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders rpc-error panel on network rejection and unrecognized simulation responses', async () => {
    const simulateTransaction = vi
      .fn()
      .mockRejectedValueOnce(new Error('RPC timeout'))
      .mockRejectedValueOnce('non-error-failure')
      .mockResolvedValueOnce({ id: 'unknown-shape' });

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
      />,
    );

    const simBtn = screen.getByRole('button', { name: /Simulate Transaction/i });

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(screen.getByText('RPC timeout')).toBeTruthy();
    });

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(screen.getByText(/Simulation request failed unexpectedly/i)).toBeTruthy();
    });

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(screen.getByText(/unrecognized simulation response/i)).toBeTruthy();
    });
  });

  it('renders void return value, auth tree, and diagnostic events on simulation success', async () => {
    const authEntry = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: Address.fromString(
              'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4',
            ).toScAddress(),
            functionName: 'approve',
            args: [xdr.ScVal.scvU32(1)],
          }),
        ),
        subInvocations: [],
      }),
    });

    const diagEventV0 = new xdr.DiagnosticEvent({
      inSuccessfulContractCall: true,
      event: new xdr.ContractEvent({
        ext: xdr.ExtensionPoint.v0(),
        type: xdr.ContractEventType.diagnostic,
        body: xdr.ContractEventBody.v0(
          new xdr.ContractEventV0({
            topics: [xdr.ScVal.scvSymbol('fn_call')],
            data: xdr.ScVal.scvU32(7),
          }),
        ),
      }),
    });

    const malformedEvent = {
      get event() {
        throw new Error('bad event');
      },
      toXDR: () => {
        throw new Error('no xdr');
      },
    } as unknown as xdr.DiagnosticEvent;

    const mockSuccess = {
      id: 'sim-5',
      latestLedger: 500004,
      minResourceFee: '200000',
      events: [diagEventV0, malformedEvent],
      result: {
        auth: [authEntry],
        retval: undefined,
      },
      transactionData: {} as rpc.Api.SimulateTransactionSuccessResponse['transactionData'],
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse;

    const simulateTransaction = vi.fn().mockResolvedValue(mockSuccess);

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Simulate Transaction/i }));

    await waitFor(() => {
      expect(screen.getByText('Simulation Succeeded')).toBeTruthy();
    });
    expect(screen.getByText('No return value (void)')).toBeTruthy();
    expect(screen.getByText('approve')).toBeTruthy();
    expect(screen.getByText(/Diagnostic Events \(2\)/)).toBeTruthy();
    expect(screen.getByText(/#1 \[fn_call\] => 7/)).toBeTruthy();
    expect(screen.getByText('#2 Diagnostic event')).toBeTruthy();
  });

  it('handles restore preamble with plain object footprint and throwing transactionData safely', async () => {
    const restorePlain = {
      id: 'sim-6',
      latestLedger: 500005,
      minResourceFee: '100000',
      events: [],
      restorePreamble: {
        minResourceFee: '500000',
        transactionData: {
          build: () => ({
            resources: {
              footprint: {
                readOnly: [{}],
                readWrite: [{}],
              },
            },
          }),
        },
      },
      transactionData: {},
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionRestoreResponse;

    const restoreThrowing = {
      id: 'sim-7',
      latestLedger: 500006,
      minResourceFee: '100000',
      events: [],
      restorePreamble: {
        minResourceFee: '600000',
        transactionData: {
          build: () => {
            throw new Error('corrupt');
          },
        },
      },
      transactionData: {},
      _parsed: true,
    } as unknown as rpc.Api.SimulateTransactionRestoreResponse;

    const simulateTransaction = vi
      .fn()
      .mockResolvedValueOnce(restorePlain)
      .mockResolvedValueOnce(restoreThrowing);

    render(
      <TransactionSimulatorCard
        network="testnet"
        initialXdr={buildValidTestnetXdr()}
        rpcServer={{ simulateTransaction }}
      />,
    );

    const simBtn = screen.getByRole('button', { name: /Simulate Transaction/i });

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(screen.getByText('2 archived ledger entries')).toBeTruthy();
    });

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(screen.getByText('0.0600000 XLM')).toBeTruthy();
    });
  });
});
