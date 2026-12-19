import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SorobanTxStepper, getStellarExpertTxUrl } from '../SorobanTxStepper';

const SAMPLE_HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('SorobanTxStepper', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders all five steps as pending in idle phase', () => {
    const { container } = render(<SorobanTxStepper phase="idle" />);
    const items = container.querySelectorAll('li.loom-tx-step');
    expect(items).toHaveLength(5);
    items.forEach((item) => {
      expect(item.getAttribute('data-step-status')).toBe('pending');
      expect(item.getAttribute('aria-current')).toBeNull();
    });
    expect(container.querySelector('.loom-tx-stepper-horizontal')).toBeTruthy();
  });

  it('highlights completed, active, and pending steps with aria-current="step"', () => {
    const { container } = render(<SorobanTxStepper phase="signing" />);
    const items = Array.from(container.querySelectorAll('li.loom-tx-step'));
    expect(items.map((el) => el.getAttribute('data-step-status'))).toEqual([
      'completed',
      'completed',
      'active',
      'pending',
      'pending',
    ]);
    expect(items[2].getAttribute('aria-current')).toBe('step');
    expect(items[0].getAttribute('aria-current')).toBeNull();
    expect(items[2].querySelector('.loom-tx-spinner')).toBeTruthy();
  });

  it('marks Confirmed step active during polling and all steps completed when confirmed', () => {
    const { container, rerender } = render(<SorobanTxStepper phase="polling" />);
    let items = Array.from(container.querySelectorAll('li.loom-tx-step'));
    expect(items.map((el) => el.getAttribute('data-step-status'))).toEqual([
      'completed',
      'completed',
      'completed',
      'completed',
      'active',
    ]);
    expect(items[4].getAttribute('aria-current')).toBe('step');

    rerender(<SorobanTxStepper phase="confirmed" txHash={SAMPLE_HASH} ledger={123456} />);
    items = Array.from(container.querySelectorAll('li.loom-tx-step'));
    expect(items.map((el) => el.getAttribute('data-step-status'))).toEqual([
      'completed',
      'completed',
      'completed',
      'completed',
      'completed',
    ]);
    expect(items.every((el) => el.getAttribute('aria-current') === null)).toBe(true);
  });

  it('announces phase transitions via aria-live="polite"', () => {
    const { container, rerender } = render(<SorobanTxStepper phase="building" />);
    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion).toBeTruthy();
    expect(liveRegion?.textContent).toBe('Building transaction');

    rerender(<SorobanTxStepper phase="simulating" />);
    expect(liveRegion?.textContent).toBe('Simulating transaction');

    rerender(<SorobanTxStepper phase="confirmed" ledger={500} />);
    expect(liveRegion?.textContent).toBe('Transaction confirmed in ledger 500');
  });

  it('renders error indicator, message, and working Retry button', () => {
    const onRetry = vi.fn();
    const { container } = render(
      <SorobanTxStepper
        phase="error"
        failedPhase="simulating"
        errorMessage="Insufficient resource fee"
        onRetry={onRetry}
      />,
    );

    const items = Array.from(container.querySelectorAll('li.loom-tx-step'));
    expect(items.map((el) => el.getAttribute('data-step-status'))).toEqual([
      'completed',
      'error',
      'pending',
      'pending',
      'pending',
    ]);
    expect(items[1].getAttribute('aria-current')).toBe('step');
    expect(screen.getByRole('alert').textContent).toContain('Insufficient resource fee');

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('omits Retry button when onRetry is not provided', () => {
    render(<SorobanTxStepper phase="error" errorMessage="Rejected by wallet" />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('links confirmed txHash to Stellar Expert for testnet, mainnet, and futurenet', () => {
    const { rerender } = render(
      <SorobanTxStepper phase="confirmed" txHash={SAMPLE_HASH} ledger={987654} network="testnet" />,
    );
    const link = screen.getByRole('link', { name: 'View on Stellar Expert' });
    expect(link.getAttribute('href')).toBe(
      `https://stellar.expert/explorer/testnet/tx/${SAMPLE_HASH}`,
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('Ledger #987,654')).toBeTruthy();

    rerender(<SorobanTxStepper phase="confirmed" txHash={SAMPLE_HASH} network="mainnet" />);
    expect(screen.getByRole('link', { name: 'View on Stellar Expert' }).getAttribute('href')).toBe(
      `https://stellar.expert/explorer/public/tx/${SAMPLE_HASH}`,
    );

    expect(getStellarExpertTxUrl(SAMPLE_HASH, 'futurenet')).toBe(
      `https://stellar.expert/explorer/futurenet/tx/${SAMPLE_HASH}`,
    );
  });

  it('supports vertical orientation and dark theme container', () => {
    const { container } = render(
      <div data-loom-theme="dark">
        <SorobanTxStepper phase="submitting" orientation="vertical" className="custom-stepper" />
      </div>,
    );
    const stepper = container.querySelector('.loom-tx-stepper');
    expect(stepper?.classList.contains('loom-tx-stepper-vertical')).toBe(true);
    expect(stepper?.classList.contains('custom-stepper')).toBe(true);
  });
});
