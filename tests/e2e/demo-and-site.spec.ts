import { expect, test, type Page } from '@playwright/test';

const account = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST';
const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const horizon = 'https://horizon-testnet.stellar.org';
const rpc = 'https://soroban-testnet.stellar.org';
const date = '2026-01-15T12:00:00Z';
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': '*' };

async function prepare(page: Page, origin: string) {
  const failures: string[] = [];
  let simulations = 0;
  let accounts = 0;
  let operations = 0;
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text());
  });
  page.on('response', response => {
    if (response.status() >= 400) failures.push(response.status() + ' ' + response.url());
  });
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') failures.push('Failed request: ' + request.url());
  });
  await page.clock.setFixedTime(new Date(date));
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    // The site's external stylesheet is intentionally replaced by local fallback fonts.
    if (url.origin === 'https://fonts.googleapis.com' && url.pathname === '/css2' && req.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    }
    if ([horizon, rpc].includes(url.origin) && req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const json = (body: unknown) => route.fulfill({ status: 200, headers, json: body });
    if (url.origin === horizon && req.method() === 'GET') {
      if (/^\/accounts\/[^/]+\/operations$/.test(url.pathname)) {
        operations++;
        const owner = url.pathname.split('/')[2];
        return json({ _links: { next: { href: horizon + url.pathname + '?cursor=1' }, prev: { href: horizon + url.pathname } }, _embedded: { records: [{ id: '1', paging_token: '1', type: 'payment', source_account: issuer, from: issuer, to: owner, amount: '12.5000000', asset_type: 'native', created_at: date }] } });
      }
      if (/^\/accounts\/[^/]+$/.test(url.pathname)) {
        accounts++;
        const owner = url.pathname.split('/')[2];
        return json({ id: owner, account_id: owner, sequence: '100', balances: [{ asset_type: 'native', balance: '1250.5000000' }], _links: {} });
      }
    }
    if (url.origin === rpc && req.method() === 'POST') {
      const { id, method } = req.postDataJSON();
      if (method === 'simulateTransaction') {
        simulations++;
        return json({ jsonrpc: '2.0', id, result: { latestLedger: 1000, error: 'Deterministic mock simulation rejection' } });
      }
      if (method === 'getHealth') return json({ jsonrpc: '2.0', id, result: { status: 'healthy', latestLedger: 1000 } });
    }
    failures.push('Unexpected external request: ' + req.url());
    await route.abort('blockedbyclient');
  });
  return { failures, get simulations() { return simulations; }, get accounts() { return accounts; }, get operations() { return operations; } };
}

for (const app of [
  { name: 'demo', origin: 'http://127.0.0.1:4180', keyLabel: 'Stellar Testnet Public Key', themeSelector: '.page', cardsSelector: '.card-container' },
  { name: 'site', origin: 'http://127.0.0.1:4181', keyLabel: 'Testnet public key', themeSelector: '.site-shell', cardsSelector: '.preview-grid' },
]) {
  test(app.name + ' renders widgets, toggles themes and validates account input offline', async ({ page }) => {
    const mock = await prepare(page, app.origin);
    await page.goto(app.origin);
    const key = page.getByRole('textbox', { name: app.keyLabel, exact: true });
    await expect(key).toHaveValue(account);
    const cards = page.locator(app.cardsSelector);
    const balance = cards.locator('.loom-balance-card');
    const history = app.name === 'demo'
      ? page.locator('.main > section > .loom-tx-history')
      : cards.locator('.loom-tx-history');
    const qr = cards.locator('.loom-qr-request');
    await expect(balance).toContainText(/1,?250\.50/);
    await expect(history).toContainText(/12\.5/);
    await expect(qr.locator('.loom-qr-container svg')).toBeVisible();
    await expect(page.locator('.loom-asset-badge').first()).toBeVisible();
    if (app.name === 'demo') {
      await expect(cards.locator('form.soroban-contract-ui')).toBeVisible();
      await expect(page.getByRole('region', { name: 'Widget Embed and Code Generator' })).toBeVisible();
      await expect(page.locator('#soroban-sandbox form.soroban-contract-ui')).toBeVisible();
    }
    const theme = page.locator(app.themeSelector);
    const initial = await theme.getAttribute('data-loom-theme');
    const next = initial === 'dark' ? 'light' : 'dark';
    const toggle = page.getByRole('button', { name: 'Switch to ' + next + ' theme' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(theme).toHaveAttribute('data-loom-theme', next);
    await page.getByRole('button', { name: 'Switch to ' + initial + ' theme' }).click();
    await expect(theme).toHaveAttribute('data-loom-theme', initial!);
    await key.fill('invalid');
    await expect(balance).toContainText(/invalid.*public key/i);
    await expect(qr).toContainText('Invalid Stellar address');
    await expect(qr.locator('.loom-qr-container svg')).toHaveCount(0);
    await key.fill(account);
    await expect(balance).toContainText(/1,?250\.50/);
    await expect(qr.locator('.loom-qr-container svg')).toBeVisible();
    expect(mock.accounts).toBeGreaterThan(0);
    expect(mock.operations).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    expect(await page.locator('img').evaluateAll(images => images.filter(image => !(image as HTMLImageElement).complete || (image as HTMLImageElement).naturalWidth === 0).map(image => (image as HTMLImageElement).src))).toEqual([]);
    expect(mock.failures).toEqual([]);
  });
}

test('demo validates Soroban arguments and handles a mocked RPC rejection', async ({ page }) => {
  const mock = await prepare(page, 'http://127.0.0.1:4180');
  await page.goto('http://127.0.0.1:4180');
  const form = page.locator('.card-container form.soroban-contract-ui');
  await expect(form).toBeVisible();
  const submit = form.getByRole('button', { name: /simulate/i });
  await expect(submit).toBeDisabled();
  await form.getByLabel(/method/i).fill('balance');
  await form.getByLabel(/arguments/i).fill('{broken');
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('Arguments must be valid JSON');
  expect(mock.simulations).toBe(0);
  await form.getByLabel(/arguments/i).fill(JSON.stringify('address:' + account));
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('Deterministic mock simulation rejection');
  expect(mock.simulations).toBe(1);
  expect(mock.failures).toEqual([]);
});
