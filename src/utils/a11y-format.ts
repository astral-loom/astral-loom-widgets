/**
 * Screen-reader friendly formatting helpers for Stellar addresses and decimal amounts.
 */

export type BalanceDirection = 'in' | 'out' | 'incoming' | 'outgoing';

/**
 * Formats a Stellar public key or contract address into a concise screen-reader label,
 * e.g. `"Stellar account starting with GABC and ending with WXYZ"`.
 */
export function formatAddressForScreenReader(
  address: string,
  prefixLen = 4,
  suffixLen = 4,
): string {
  const trimmed = address.trim();
  if (trimmed.length === 0) {
    return 'Empty Stellar account';
  }
  if (trimmed.length <= prefixLen + suffixLen) {
    return `Stellar account ${trimmed}`;
  }
  const start = trimmed.slice(0, prefixLen);
  const end = trimmed.slice(-suffixLen);
  return `Stellar account starting with ${start} and ending with ${end}`;
}

/**
 * Trims unnecessary trailing decimal zeros (e.g. `10.0000000` -> `10`, `0.5000` -> `0.5`)
 * and formats an amount + asset code (and optional direction) for screen readers.
 */
export function formatBalanceForScreenReader(
  amount: string | number,
  assetCode: string,
  direction?: BalanceDirection,
): string {
  const raw = String(amount).trim();
  const isNegative = raw.startsWith('-');
  const unsigned = raw.replace(/^[+-]/, '');

  const normalized = unsigned.includes('.')
    ? unsigned.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
    : unsigned;

  const signedAmount = isNegative ? `-${normalized}` : normalized;
  const asset = assetCode.trim() || 'XLM';

  if (direction === 'in' || direction === 'incoming') {
    return `Received ${signedAmount} ${asset}`;
  }
  if (direction === 'out' || direction === 'outgoing') {
    return `Sent ${signedAmount} ${asset}`;
  }
  return `${signedAmount} ${asset}`;
}
