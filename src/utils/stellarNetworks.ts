import { Networks } from '@stellar/stellar-sdk';

/** Public Horizon endpoints per network name. */
export const HORIZON_URLS: Record<string, string> = {
  testnet: 'https://horizon-testnet.stellar.org',
  mainnet: 'https://horizon.stellar.org',
  futurenet: 'https://horizon-futurenet.stellar.org',
};

/** Network passphrases per network name. */
export const NETWORK_PASSPHRASES: Record<string, string> = {
  testnet: Networks.TESTNET,
  mainnet: Networks.PUBLIC,
  futurenet: Networks.FUTURENET,
};

/** Picks the Horizon base URL: an explicit override wins, then the network preset. */
export function resolveHorizonUrl(network: string, override?: string): string {
  const url = override?.trim() || HORIZON_URLS[network] || HORIZON_URLS.testnet || '';
  // Trim trailing slashes with a linear scan: a regex like /\/+$/ is polynomial on
  // long runs of '/', which CodeQL flags because the override is caller-supplied.
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) end -= 1;
  return url.slice(0, end);
}
