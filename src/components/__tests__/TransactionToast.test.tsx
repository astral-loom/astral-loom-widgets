import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TransactionToastProvider, useTransactionToast } from '../TransactionToast';

function ToastActions(): React.ReactElement {
  const { notifyPending, notifySuccess, notifyError } = useTransactionToast();

  return (
    <>
      <button
        type="button"
        onClick={() =>
          notifyPending({ id: 'tx-1', title: 'Payment', network: 'testnet', hash: 'abc123' })
        }
      >
        Start
      </button>
      <button
        type="button"
        onClick={() =>
          notifySuccess({ id: 'tx-1', title: 'Payment', network: 'testnet', hash: 'abc123' })
        }
      >
        Resolve
      </button>
      <button
        type="button"
        onClick={() => notifyError({ id: 'tx-2', title: 'Swap', message: 'Rejected' })}
      >
        Fail
      </button>
    </>
  );
}

function renderToastApp() {
  return render(
    <TransactionToastProvider>
      <ToastActions />
    </TransactionToastProvider>,
  );
}

describe('TransactionToast', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('updates a pending toast in place and links to Stellar Expert', () => {
    renderToastApp();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText('Pending...')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.queryAllByText('Payment')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'View on Stellar Expert' }).getAttribute('href')).toBe(
      'https://stellar.expert/explorer/testnet/tx/abc123',
    );
    expect(document.querySelector('[aria-live="polite"]')).toBeTruthy();
    expect(document.querySelector('[aria-live="assertive"]')).toBeTruthy();
  });

  it('pauses auto-dismiss while hovered and resumes for the remaining time', () => {
    vi.useFakeTimers();
    renderToastApp();
    fireEvent.click(screen.getByRole('button', { name: 'Fail' }));
    const toast = screen.getByRole('alert');

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText('Rejected')).toBeTruthy();

    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(screen.getByText('Rejected')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Rejected')).toBeNull();
  });

  it('pauses auto-dismiss while focused and resumes when focus leaves', () => {
    vi.useFakeTimers();
    renderToastApp();
    fireEvent.click(screen.getByRole('button', { name: 'Fail' }));
    const dismissButton = screen.getByRole('button', { name: 'Dismiss Swap notification' });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.focus(dismissButton);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText('Rejected')).toBeTruthy();

    fireEvent.blur(dismissButton, { relatedTarget: null });
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(screen.getByText('Rejected')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Rejected')).toBeNull();
  });

  it('clears dismissal timers when a toast is dismissed or its provider unmounts', () => {
    vi.useFakeTimers();
    const view = renderToastApp();
    fireEvent.click(screen.getByRole('button', { name: 'Fail' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Swap notification' }));
    expect(vi.getTimerCount()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Fail' }));
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
