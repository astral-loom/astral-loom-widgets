/**
 * Shortens a Stellar key for display: `GABC...WXYZ`. Keys of 12 characters or
 * fewer are returned unchanged.
 */
export function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}
