import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Account, Asset, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { ConfirmTransactionModal } from '../ConfirmTransactionModal';
import type { CleanupHarness } from '../../__tests__/cleanup-regression.test';

export default (harness: CleanupHarness) => ({
  ConfirmTransactionModal: [
    {
      name: 'unmounts during pending confirmation without scheduling timers',
      run: async () => {
        const pending = harness.deferred<void>();
        const tx = new TransactionBuilder(new Account(harness.accountKey, '1'), {
          fee: '100',
          networkPassphrase: Networks.TESTNET,
        })
          .addOperation(
            Operation.payment({
              destination: harness.counterpartyKey,
              asset: Asset.native(),
              amount: '1',
            }),
          )
          .setTimeout(300)
          .build();
        const { unmount } = render(
          <ConfirmTransactionModal
            isOpen
            xdr={tx.toXDR()}
            network="testnet"
            onConfirm={() => pending.promise}
            onCancel={() => undefined}
          />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
        await harness.flushAsync();
        unmount();
        pending.resolve();
        await harness.flushAsync();
        harness.expectNoPendingTimers();
      },
    },
  ],
});
