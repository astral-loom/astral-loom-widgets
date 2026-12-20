import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SessionTimeoutNotice } from '../SessionTimeoutNotice';

afterEach(cleanup);
describe('SessionTimeoutNotice', () => {
  it('explains an account switch and truncates both keys', () => {
    render(<SessionTimeoutNotice reason="account-switched" previousPublicKey="G12345678901234567890" currentPublicKey="G09876543210987654321" onReconnect={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toContain('Wallet account changed');
    expect(screen.getByText(/G12345…567890/)).toBeTruthy();
    expect(screen.getByText(/G09876…654321/)).toBeTruthy();
  });
  it('reports reconnect errors and dismisses', async () => {
    const onDismiss = vi.fn();
    render(<SessionTimeoutNotice reason="expired" variant="modal" onReconnect={async () => { throw new Error('Wallet unavailable'); }} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect wallet' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Wallet unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
