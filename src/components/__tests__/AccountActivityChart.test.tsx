import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({ callMock: vi.fn() }));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        payments() {
          return {
            forAccount: () => ({
              order: () => ({ limit: () => ({ call: state.callMock }) }),
            }),
          };
        }
      },
    },
  };
});

import { AccountActivityChart } from '../AccountActivityChart';
import type { AccountActivityPoint } from '../AccountActivityChart';

const me = Keypair.random().publicKey();
const other = Keypair.random().publicKey();

const data: AccountActivityPoint[] = [
  { label: 'Mon', incoming: 100, outgoing: 40 },
  { label: 'Tue', incoming: 20, outgoing: 80 },
  { label: 'Wed', incoming: 0, outgoing: 0 },
];

function noNaN(container: HTMLElement) {
  for (const el of container.querySelectorAll('svg *')) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.value).not.toMatch(/NaN|Infinity/);
    }
  }
}

describe('AccountActivityChart', () => {
  let errSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    const actWarnings = errSpy.mock.calls.filter((c) => String(c[0]).includes('act('));
    expect(actWarnings).toEqual([]);
    errSpy.mockRestore();
    cleanup();
  });

  it('renders bars for array data with token-based classes', () => {
    const { container } = render(<AccountActivityChart data={data} />);
    expect(container.querySelectorAll('.loom-activity-point')).toHaveLength(3);
    expect(container.querySelectorAll('.loom-activity-bar--in')).toHaveLength(3);
    expect(container.querySelectorAll('.loom-activity-bar--out')).toHaveLength(3);
    expect(screen.getByText(/120 incoming, 120 outgoing/)).toBeTruthy();
    noNaN(container);
  });

  it('applies height and className', () => {
    const { container } = render(<AccountActivityChart data={data} height={200} className="x" />);
    expect(container.querySelector('.loom-activity.x')).toBeTruthy();
    expect(container.querySelector('.loom-activity-plot')?.getAttribute('style')).toContain(
      '200px',
    );
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 320 200');
  });

  it('falls back to default height for invalid values', () => {
    const { container } = render(<AccountActivityChart data={data} height={NaN} />);
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 320 120');
    noNaN(container);
  });

  it('handles empty data', () => {
    const { container } = render(<AccountActivityChart data={[]} />);
    expect(screen.getByText('No activity to display')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('handles single-point data without NaN', () => {
    const { container } = render(
      <AccountActivityChart data={[{ label: 'Only', incoming: 5, outgoing: 1 }]} />,
    );
    expect(container.querySelectorAll('.loom-activity-point')).toHaveLength(1);
    noNaN(container);
  });

  it('handles all-zero data without NaN', () => {
    const { container } = render(
      <AccountActivityChart
        data={[
          { label: 'a', incoming: 0, outgoing: 0 },
          { label: 'b', incoming: 0, outgoing: 0 },
        ]}
      />,
    );
    expect(screen.getByText('No payment volume in this period.')).toBeTruthy();
    noNaN(container);
  });

  it('sanitizes non-finite and negative values', () => {
    const { container } = render(
      <AccountActivityChart
        data={[
          { label: 'bad', incoming: NaN, outgoing: -5 },
          { label: 'ok', incoming: 3, outgoing: Infinity },
        ]}
      />,
    );
    noNaN(container);
  });

  it('shows a tooltip on hover and hides it on leave', () => {
    const { container } = render(<AccountActivityChart data={data} />);
    const point = container.querySelectorAll('.loom-activity-point')[0];
    fireEvent.mouseEnter(point);
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('Mon');
    expect(tip.textContent).toContain('In: 100');
    expect(tip.textContent).toContain('Out: 40');
    expect(point.getAttribute('aria-describedby')).toBe(tip.id);
    fireEvent.mouseLeave(point);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('supports focus, keyboard navigation and Escape', () => {
    const { container } = render(<AccountActivityChart data={data} />);
    const points = () => container.querySelectorAll<SVGElement>('.loom-activity-point');
    expect(points()[0].getAttribute('tabindex')).toBe('0');
    expect(points()[1].getAttribute('tabindex')).toBe('-1');
    fireEvent.focus(points()[0]);
    expect(screen.getByRole('tooltip').textContent).toContain('Mon');
    fireEvent.keyDown(points()[0], { key: 'ArrowRight' });
    expect(screen.getByRole('tooltip').textContent).toContain('Tue');
    expect(points()[1].getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(points()[1], { key: 'End' });
    expect(screen.getByRole('tooltip').textContent).toContain('Wed');
    fireEvent.keyDown(points()[2], { key: 'ArrowRight' });
    expect(screen.getByRole('tooltip').textContent).toContain('Wed');
    fireEvent.keyDown(points()[2], { key: 'Home' });
    expect(screen.getByRole('tooltip').textContent).toContain('Mon');
    fireEvent.keyDown(points()[0], { key: 'ArrowLeft' });
    expect(screen.getByRole('tooltip').textContent).toContain('Mon');
    fireEvent.keyDown(points()[0], { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.keyDown(points()[0], { key: 'a' });
    fireEvent.focus(points()[1]);
    fireEvent.blur(points()[1]);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('labels each point for screen readers', () => {
    const { container } = render(<AccountActivityChart data={data} />);
    expect(container.querySelector('.loom-activity-point')?.getAttribute('aria-label')).toBe(
      'Mon: incoming 100, outgoing 40',
    );
  });

  it('toggles the accessible data table', () => {
    render(<AccountActivityChart data={data} />);
    const btn = screen.getByRole('button', { name: 'Show data table' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(btn.textContent).toBe('Hide data table');
    const table = screen.getByRole('table');
    expect(table.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(screen.getByRole('rowheader', { name: 'Mon' })).toBeTruthy();
    fireEvent.click(btn);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('keeps the table available to screen readers when the toggle is disabled', () => {
    render(<AccountActivityChart data={data} showTableToggle={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('uses --loom-* tokens and supports dark theme', () => {
    const css = readCss();
    expect(css).toContain('var(--loom-success');
    expect(css).toContain('var(--loom-danger');
    const { container } = render(
      <div data-loom-theme="dark">
        <AccountActivityChart data={data} />
      </div>,
    );
    expect(container.querySelector('[data-loom-theme="dark"] .loom-activity')).toBeTruthy();
  });

  describe('Horizon aggregation', () => {
    const rec = (over: Record<string, unknown>) => ({
      type: 'payment',
      created_at: '2026-01-02T10:00:00Z',
      amount: '10.5',
      from: other,
      to: me,
      asset_type: 'native',
      ...over,
    });

    it('aggregates payments per day and shows loading state', async () => {
      state.callMock.mockResolvedValueOnce({
        records: [
          rec({}),
          rec({ amount: '4.5', created_at: '2026-01-02T23:00:00Z' }),
          rec({ from: me, to: other, amount: '3', created_at: '2026-01-01T01:00:00Z' }),
          rec({ type: 'create_account' }),
          rec({ from: me, to: me }),
          rec({ asset_type: 'credit_alphanum4', asset_code: 'USDC', amount: 'bad' }),
        ],
      });
      render(<AccountActivityChart data={{ publicKey: me, network: 'testnet' }} />);
      expect(screen.getByRole('status').textContent).toContain('Loading');
      await waitFor(() => expect(screen.getByRole('group')).toBeTruthy());
      fireEvent.click(screen.getByRole('button', { name: 'Show data table' }));
      const rows = screen.getAllByRole('row');
      expect(rows[1].textContent).toBe('2026-01-0103');
      expect(rows[2].textContent).toBe('2026-01-02150');
    });

    it('filters by assetCode', async () => {
      state.callMock.mockResolvedValueOnce({
        records: [
          rec({}),
          rec({ asset_type: 'credit_alphanum4', asset_code: 'USDC', amount: '7' }),
        ],
      });
      render(
        <AccountActivityChart data={{ publicKey: me, network: 'mainnet', assetCode: 'USDC' }} />,
      );
      await waitFor(() => expect(screen.getByRole('group')).toBeTruthy());
      expect(screen.getByText(/7 incoming, 0 outgoing/)).toBeTruthy();
    });

    it('shows an error when the fetch fails', async () => {
      state.callMock.mockRejectedValueOnce(new Error('Boom'));
      render(<AccountActivityChart data={{ publicKey: me, network: 'testnet' }} />);
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Boom'));
    });

    it('uses a generic message for non-Error rejections', async () => {
      state.callMock.mockRejectedValueOnce('nope');
      render(<AccountActivityChart data={{ publicKey: me, network: 'testnet' }} />);
      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).toContain('Failed to fetch account activity'),
      );
    });

    it('rejects invalid keys and unknown networks without fetching', () => {
      const { unmount } = render(
        <AccountActivityChart data={{ publicKey: 'nope', network: 'testnet' }} />,
      );
      expect(screen.getByRole('alert').textContent).toContain('Invalid Stellar public key');
      unmount();
      render(
        <AccountActivityChart data={{ publicKey: me, network: 'bogus' as unknown as 'testnet' }} />,
      );
      expect(screen.getByRole('alert').textContent).toContain('Unknown network');
      expect(state.callMock).not.toHaveBeenCalled();
    });

    it('shows an empty state without a public key', () => {
      render(<AccountActivityChart data={{ publicKey: '', network: 'testnet' }} />);
      expect(screen.getByText('No public key provided')).toBeTruthy();
    });

    it('does not update state after unmount', async () => {
      let resolve!: (v: unknown) => void;
      state.callMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      const { unmount } = render(
        <AccountActivityChart data={{ publicKey: me, network: 'testnet' }} />,
      );
      unmount();
      resolve({ records: [rec({})] });
      await Promise.resolve();
    });
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
function readCss(): string {
  return readFileSync(resolve(__dirname, '../AccountActivityChart.css'), 'utf8');
}
