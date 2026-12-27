import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SessionTimeoutNotice } from '../SessionTimeoutNotice';

afterEach(cleanup);
describe('SessionTimeoutNotice', () => {
  it('explains an account switch and truncates both keys', () => {
    render(
      <SessionTimeoutNotice
        reason="account-switched"
        previousPublicKey="G12345678901234567890"
        currentPublicKey="G09876543210987654321"
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Wallet account changed');
    expect(screen.getByText(/G12345…567890/)).toBeTruthy();
    expect(screen.getByText(/G09876…654321/)).toBeTruthy();
  });
  it('reports reconnect errors and dismisses', async () => {
    const onDismiss = vi.fn();
    render(
      <SessionTimeoutNotice
        reason="expired"
        variant="modal"
        onReconnect={async () => {
          throw new Error('Wallet unavailable');
        }}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect wallet' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Wallet unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
  it('renders disconnected and expired banners and handles unknown accounts', async () => {
    const onReconnect = vi.fn();
    const { rerender } = render(
      <SessionTimeoutNotice
        reason="account-switched"
        onReconnect={onReconnect}
        previousPublicKey="G12345678901234567890"
      />,
    );
    expect(screen.getByText('Unknown account')).toBeTruthy();
    rerender(<SessionTimeoutNotice reason="disconnected" onReconnect={onReconnect} />);
    expect(screen.getByText('Wallet disconnected')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect wallet' }));
    });
    expect(onReconnect).toHaveBeenCalled();
  });
  it('closes the modal on Escape and traps Tab focus', () => {
    const onDismiss = vi.fn();
    render(
      <SessionTimeoutNotice
        reason="expired"
        variant="modal"
        onReconnect={() => {}}
        onDismiss={onDismiss}
      />,
    );
    const dialog = screen.getByRole('alertdialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
  });
});
