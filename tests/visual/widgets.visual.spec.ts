import { test, expect, type Route } from '@playwright/test';
import { account, issuer, poolId, balances, fees, timestamp, fixtureNames } from './fixtures';

const origin = 'http://127.0.0.1:4179';
const horizon = 'https://horizon-testnet.stellar.org';
const rpc = 'https://soroban-testnet.stellar.org';
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': '*',
};

async function respond(route: Route, json: unknown) {
  await route.fulfill({ status: 200, headers, json });
}

test('widget gallery snapshots and page overflow', async ({ page }, testInfo) => {
  const unexpected: string[] = [];
  const errors: string[] = [];
  let simulationRequests = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date(timestamp));
  await page.addInitScript(() => {
    let counter = 1;
    const orig = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, 'getRandomValues', {
      value: <T extends ArrayBufferView>(arr: T): T => {
        if (arr instanceof Uint8Array) {
          arr.fill(counter++);
          return arr;
        }
        return orig(arr);
      },
    });
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if ((url.origin === horizon || url.origin === rpc) && request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers });
    }
    if (url.origin === horizon && request.method() === 'GET') {
      if (url.pathname.endsWith('/operations')) {
        return respond(route, {
          _links: {
            next: { href: horizon + '/accounts/' + account + '/operations?cursor=2' },
            prev: { href: horizon + '/accounts/' + account + '/operations' },
          },
          _embedded: {
            records: [
              {
                id: '1',
                paging_token: '1',
                type: 'payment',
                source_account: issuer,
                from: issuer,
                to: account,
                amount: '12.5000000',
                asset_type: 'native',
                created_at: timestamp,
              },
              {
                id: '2',
                paging_token: '2',
                type: 'payment',
                source_account: account,
                from: account,
                to: issuer,
                amount: '4.0000000',
                asset_type: 'native',
                created_at: timestamp,
              },
            ],
          },
        });
      }
      if (url.pathname.startsWith('/accounts/'))
        return respond(route, {
          id: account,
          account_id: account,
          sequence: '100',
          subentry_count: 1,
          num_sponsoring: 0,
          num_sponsored: 0,
          balances,
          signers: [],
          thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
          flags: {},
          _links: {},
        });
      if (url.pathname === '/claimable_balances') {
        return respond(route, {
          _embedded: {
            records: [
              {
                id: 'cb-1',
                amount: '25.0000000',
                asset: 'native',
                last_modified_time: timestamp,
                claimants: [{ destination: account, predicate: 'unconditional' }],
              },
            ],
          },
          _links: {
            next: { href: horizon + '/claimable_balances?cursor=1' },
            prev: { href: horizon + '/claimable_balances' },
          },
        });
      }
      if (url.pathname.startsWith('/liquidity_pools/')) {
        return respond(route, {
          id: poolId,
          fee_bp: 30,
          total_shares: '1000.0000000',
          reserves: [
            { asset: 'native', amount: '5000.0000000' },
            { asset: 'USDC:' + issuer, amount: '600.0000000' },
          ],
        });
      }
      if (url.pathname === '/fee_stats') return respond(route, fees);
      if (url.pathname === '/ledgers')
        return respond(route, {
          _embedded: { records: [{ sequence: 1000, base_reserve_in_stroops: 5000000 }] },
          _links: {
            next: { href: horizon + '/ledgers?cursor=1000' },
            prev: { href: horizon + '/ledgers' },
          },
        });
      if (url.pathname === '/trade_aggregations')
        return respond(route, {
          _embedded: {
            records: [
              { timestamp: '1768478400000', open: '0.12', close: '0.13', base_volume: '1000' },
            ],
          },
        });
      if (url.pathname === '/order_book') {
        return respond(route, {
          bids: [
            { price: '0.1200', amount: '500.0000000' },
            { price: '0.1190', amount: '300.0000000' },
          ],
          asks: [
            { price: '0.1210', amount: '400.0000000' },
            { price: '0.1220', amount: '600.0000000' },
          ],
          base: { asset_type: 'native' },
          counter: { asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: issuer },
        });
      }
      if (url.pathname === '/')
        return respond(route, { history_latest_ledger: 1000, core_latest_ledger: 1000 });
    }
    if (url.origin === rpc && request.method() === 'POST') {
      const { method, id } = request.postDataJSON();
      if (method === 'simulateTransaction') {
        simulationRequests += 1;
        return respond(route, {
          jsonrpc: '2.0',
          id,
          result: { latestLedger: 1000, error: 'Fixture simulation rejected' },
        });
      }
      const results: Record<string, unknown> = {
        getHealth: {
          status: 'healthy',
          latestLedger: 1000,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        },
        getLatestLedger: { id: 'a'.repeat(64), sequence: 1000, protocolVersion: 23 },
        getLedgerEntries: { entries: [], latestLedger: 1000 },
        getEvents: { events: [], latestLedger: 1000, cursor: '1000' },
      };
      if (method in results) return respond(route, { jsonrpc: '2.0', id, result: results[method] });
    }
    unexpected.push(request.method() + ' ' + request.url());
    await route.abort('blockedbyclient');
  });
  const theme = testInfo.project.name.replace(/-(desktop|mobile)$/, '');
  await page.goto('/tests/visual/?theme=' + theme);
  const fixtures = page.locator('.fixture');
  try {
    await expect(fixtures).toHaveCount(fixtureNames.length);
  } catch (error) {
    throw new Error('Visual gallery did not render. Browser errors: ' + errors.join('; '), {
      cause: error,
    });
  }
  for (const name of fixtureNames) await expect(page.getByTestId(name)).toBeVisible();
  await expect(page.getByTestId('BalanceCard')).toContainText('1250.5000000');
  await expect(page.getByTestId('TransactionHistory')).toContainText('12.5000000');
  await expect(page.getByTestId('SignerProgressTracker')).toContainText('0 / 2');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('html')).toHaveAttribute('data-loom-theme', theme);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
  for (const fixture of await fixtures.all()) {
    const name = await fixture.getAttribute('data-testid');
    if (name === 'ConfirmTransactionModal') continue;
    // Collect every missing/different snapshot in one run; soft failures still fail the test.
    await expect.soft(fixture).toHaveScreenshot(name + '.png');
  }
  const simulation = page.getByTestId('SorobanContractUI');
  await simulation.getByRole('button', { name: 'Simulate Invocation' }).click();
  await expect(simulation.getByRole('alert')).toContainText('Fixture simulation rejected');
  expect(simulationRequests).toBeGreaterThan(0);
  await expect.soft(simulation).toHaveScreenshot('SorobanContractUI-error.png');
  await page
    .getByTestId('ConfirmTransactionModal')
    .getByRole('button', { name: 'Review transaction' })
    .click();
  const modal = page.getByRole('dialog', { name: 'Confirm transaction' });
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('12.5');
  await expect(modal).toContainText('testnet');
  await expect.soft(modal).toHaveScreenshot('ConfirmTransactionModal.png');
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
