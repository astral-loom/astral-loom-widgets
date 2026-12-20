import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';

const state = vi.hoisted(() => ({
  horizonUrls: [] as string[],
  balances: vi.fn(),
  operations: vi.fn(),
}));

vi.mock('@stellar/stellar-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk')>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: class MockHorizonServer {
        constructor(url: string) {
          state.horizonUrls.push(url);
        }
        accounts() {
          return { accountId: (id: string) => ({ call: () => state.balances(id) }) };
        }
        operations() {
          return {
            forAccount: (id: string) => ({
              order: () => ({
                limit: () => ({ call: () => state.operations(id) }),
              }),
            }),
          };
        }
      },
    },
  };
});

import { PortfolioDashboard, type PortfolioAccount } from '../PortfolioDashboard';

const treasury = Keypair.random().publicKey();
const savings = Keypair.random().publicKey();
const cold = Keypair.random().publicKey();
const counterparty = Keypair.random().publicKey();

const accounts: PortfolioAccount[] = [
  { publicKey: treasury, label: 'Treasury' },
  { publicKey: savings, label: 'Savings' },
  { publicKey: cold },
];

/** Distinct, recognisable data per account so stale rows are easy to spot. */
function balancesFor(id: string) {
  const amount = { [treasury]: '111.0000000', [savings]: '222.0000000', [cold]: '333.0000000' }[id];
  return { balances: [{ asset_type: 'native', balance: amount }] };
}

function operationsFor(id: string) {
  const amount = { [treasury]: '11.0000000', [savings]: '22.0000000', [cold]: '33.0000000' }[id];
  return {
    records: [
      {
        id: `${id}-op`,
        created_at: '2026-12-01T10:00:00Z',
        type: 'payment',
        source_account: counterparty,
        from: counterparty,
        to: id,
        amount,
        asset_type: 'native',
      },
    ],
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function flushAsync(): Promise<void> {
  await act(async () => {});
}

describe('PortfolioDashboard', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    state.horizonUrls = [];
    state.balances.mockReset();
    state.operations.mockReset();
    state.balances.mockImplementation((id: string) => Promise.resolve(balancesFor(id)));
    state.operations.mockImplementation((id: string) => Promise.resolve(operationsFor(id)));
    consoleError = vi.spyOn(console, 'error');
  });

  afterEach(() => {
    cleanup();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('renders an account tab per account and loads the first one', async () => {
    render(<PortfolioDashboard accounts={accounts} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.querySelector('.loom-portfolio-tab-name')?.textContent)).toEqual([
      'Treasury',
      'Savings',
      `${cold.slice(0, 4)}...${cold.slice(-4)}`,
    ]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tablist', { name: 'Accounts' })).toBeTruthy();
    expect(screen.getByText('Watch-only')).toBeTruthy();

    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);

    expect(await screen.findByText('111.0000000')).toBeTruthy();
    expect(await screen.findByText('+11.0000000')).toBeTruthy();
    expect(state.balances).toHaveBeenCalledWith(treasury);
    expect(state.operations).toHaveBeenCalledWith(treasury);
  });

  it('passes network and horizonUrl through to the child widgets', async () => {
    const { unmount } = render(<PortfolioDashboard accounts={accounts} network="mainnet" />);
    await screen.findByText('111.0000000');
    expect(state.horizonUrls).toEqual([
      'https://horizon.stellar.org',
      'https://horizon.stellar.org',
    ]);
    expect(screen.getByText('mainnet')).toBeTruthy();
    unmount();

    state.horizonUrls = [];
    render(<PortfolioDashboard accounts={accounts} horizonUrl="https://horizon.example.org" />);
    await screen.findByText('111.0000000');
    expect(state.horizonUrls).toEqual([
      'https://horizon.example.org',
      'https://horizon.example.org',
    ]);
  });

  it('switches balances, history and the receive QR together without showing stale data', async () => {
    const onAccountChange = vi.fn();
    render(<PortfolioDashboard accounts={accounts} onAccountChange={onAccountChange} />);
    await screen.findByText('111.0000000');
    await screen.findByText('+11.0000000');

    fireEvent.click(screen.getByRole('button', { name: 'Receive' }));
    const drawer = screen.getByRole('region', { name: 'Receive to Treasury' });
    expect(drawer.querySelector('[data-sep0007-uri]')?.getAttribute('data-sep0007-uri')).toContain(
      treasury,
    );

    const savingsBalances = deferred<ReturnType<typeof balancesFor>>();
    const savingsHistory = deferred<ReturnType<typeof operationsFor>>();
    state.balances.mockImplementationOnce(() => savingsBalances.promise);
    state.operations.mockImplementationOnce(() => savingsHistory.promise);

    fireEvent.click(screen.getByRole('tab', { name: /Savings/ }));

    // Straight after the switch, before Horizon answers: nothing from Treasury
    // is left on screen, both widgets show their loading state, and the QR
    // already points at Savings.
    expect(onAccountChange).toHaveBeenCalledTimes(1);
    expect(onAccountChange).toHaveBeenCalledWith(accounts[1], 1);
    expect(screen.queryByText('111.0000000')).toBeNull();
    expect(screen.queryByText('+11.0000000')).toBeNull();
    expect(screen.queryByText('No balances found.')).toBeNull();
    expect(screen.queryByText('No recent transactions found.')).toBeNull();
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toEqual([
      'Loading balances...',
      'Loading transaction history...',
    ]);
    const savingsDrawer = screen.getByRole('region', { name: 'Receive to Savings' });
    expect(
      savingsDrawer.querySelector('[data-sep0007-uri]')?.getAttribute('data-sep0007-uri'),
    ).toContain(savings);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(
      screen.getByRole('tab', { name: /Savings/ }).id,
    );

    savingsBalances.resolve(balancesFor(savings));
    savingsHistory.resolve(operationsFor(savings));
    expect(await screen.findByText('222.0000000')).toBeTruthy();
    expect(await screen.findByText('+22.0000000')).toBeTruthy();
  });

  it("never commits the previous account's data after a switch, even for one frame", async () => {
    const { container } = render(<PortfolioDashboard accounts={accounts} />);
    await screen.findByText('111.0000000');
    await screen.findByText('+11.0000000');

    state.balances.mockImplementationOnce(() => new Promise(() => {}));
    state.operations.mockImplementationOnce(() => new Promise(() => {}));

    // Record the DOM after every React commit. A MutationObserver callback runs
    // before React's follow-up render, so it sees each intermediate commit.
    // The click is dispatched natively (outside act) so commits are not batched.
    const commits: string[] = [];
    const observer = new MutationObserver(() => commits.push(container.textContent ?? ''));
    observer.observe(container, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    const reactActEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    reactActEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      screen.getByRole('tab', { name: /Savings/ }).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      reactActEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
      observer.disconnect();
    }

    expect(commits.length).toBeGreaterThan(0);
    for (const commit of commits) {
      expect(commit).not.toContain('111.0000000');
      expect(commit).not.toContain('+11.0000000');
      expect(commit).not.toContain('No balances found.');
      expect(commit).not.toContain('No recent transactions found.');
    }
    expect(commits[commits.length - 1]).toContain('Loading balances...');
    expect(commits[commits.length - 1]).toContain('Loading transaction history...');
  });

  it('ignores a slow response for the account the user switched away from', async () => {
    const treasuryBalances = deferred<ReturnType<typeof balancesFor>>();
    const treasuryHistory = deferred<ReturnType<typeof operationsFor>>();
    state.balances.mockImplementationOnce(() => treasuryBalances.promise);
    state.operations.mockImplementationOnce(() => treasuryHistory.promise);

    render(<PortfolioDashboard accounts={accounts} />);
    fireEvent.click(screen.getByRole('tab', { name: /Savings/ }));
    expect(await screen.findByText('222.0000000')).toBeTruthy();

    treasuryBalances.resolve(balancesFor(treasury));
    treasuryHistory.resolve(operationsFor(treasury));
    await flushAsync();

    expect(screen.queryByText('111.0000000')).toBeNull();
    expect(screen.queryByText('+11.0000000')).toBeNull();
    expect(screen.getByText('222.0000000')).toBeTruthy();
    expect(screen.getByText('+22.0000000')).toBeTruthy();
  });

  it('supports keyboard navigation between account tabs with manual activation', async () => {
    const onAccountChange = vi.fn();
    render(<PortfolioDashboard accounts={accounts} onAccountChange={onAccountChange} />);
    await screen.findByText('111.0000000');

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);

    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[1]);
    fireEvent.keyDown(tabs[1], { key: 'End' });
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[0]);
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2], { key: 'Home' });
    expect(document.activeElement).toBe(tabs[0]);

    // Moving focus alone does not switch accounts or hit Horizon again.
    expect(onAccountChange).not.toHaveBeenCalled();
    expect(state.balances).toHaveBeenCalledTimes(1);

    // Enter/Space on a focused tab activates it (native button click).
    fireEvent.keyDown(tabs[0], { key: 'End' });
    fireEvent.click(document.activeElement as HTMLElement);
    expect(onAccountChange).toHaveBeenCalledWith(accounts[2], 2);
    expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, -1, 0]);
    expect(await screen.findByText('333.0000000')).toBeTruthy();
  });

  it('does not call onAccountChange when the selected tab is clicked again', async () => {
    const onAccountChange = vi.fn();
    render(<PortfolioDashboard accounts={accounts} onAccountChange={onAccountChange} />);
    await screen.findByText('111.0000000');

    fireEvent.click(screen.getByRole('tab', { name: /Treasury/ }));
    expect(onAccountChange).not.toHaveBeenCalled();
    expect(state.balances).toHaveBeenCalledTimes(1);
  });

  it('toggles the receive drawer from the keyboard and closes it with Escape', async () => {
    render(<PortfolioDashboard accounts={accounts} />);
    await screen.findByText('111.0000000');

    const toggle = screen.getByRole('button', { name: 'Receive' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const drawerId = toggle.getAttribute('aria-controls')!;
    const drawer = document.getElementById(drawerId)!;
    expect(drawer.hidden).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('Hide receive');
    expect(drawer.hidden).toBe(false);
    expect(within(drawer).getByText('Treasury')).toBeTruthy();

    const close = within(drawer).getByRole('button', { name: 'Close receive panel' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(drawer.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(toggle);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close receive panel' }));
    expect(drawer.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it('hides the receive drawer entirely when showQrReceive is false', async () => {
    const { container } = render(<PortfolioDashboard accounts={accounts} showQrReceive={false} />);
    await screen.findByText('111.0000000');

    expect(screen.queryByRole('button', { name: 'Receive' })).toBeNull();
    expect(container.querySelector('.loom-portfolio-receive')).toBeNull();
    expect(container.querySelector('[data-sep0007-uri]')).toBeNull();
  });

  it('keeps a valid selection when the selected account is removed', async () => {
    const { rerender } = render(<PortfolioDashboard accounts={accounts} />);
    fireEvent.click(screen.getByRole('tab', { name: /^[A-Z0-9]{4}\.\.\./ }));
    expect(await screen.findByText('333.0000000')).toBeTruthy();

    rerender(<PortfolioDashboard accounts={accounts.slice(0, 2)} />);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: /Savings/ }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByText('222.0000000')).toBeTruthy();
  });

  it('shows an empty state when there are no accounts', () => {
    render(<PortfolioDashboard accounts={[]} className="mine" />);
    expect(screen.getByText('No accounts to display.')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('region', { name: 'Portfolio' }).className).toContain('mine');
    expect(state.balances).not.toHaveBeenCalled();
  });
});
