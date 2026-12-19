/**
 * Exact Stellar amount handling on strings and `BigInt`.
 *
 * Stellar amounts are int64 counts of stroops (1 XLM = 10^7 stroops), which
 * Horizon serialises as decimal strings with seven fractional digits. Routing
 * them through `Number` rounds anything past 2^53 stroops and can print
 * binary-float noise, so every helper here parses the string into an integer
 * stroop count and formats it back with integer arithmetic only.
 */

/** Fractional digits in a Stellar amount (1 stroop = 0.0000001). */
export const STELLAR_DECIMALS = 7;

const SCALE = 10n ** BigInt(STELLAR_DECIMALS);

/** The largest amount an int64 stroop count can hold: 922337203685.4775807. */
export const MAX_STELLAR_STROOPS = 2n ** 63n - 1n;

const AMOUNT_PATTERN = /^([+-]?)(\d+)(?:\.(\d*))?$|^([+-]?)\.(\d+)$/;

/**
 * Parses a decimal amount string into an exact stroop count.
 *
 * Accepts an optional sign, digits, and at most seven fractional digits
 * (`'10'`, `'0.0000001'`, `'.5'`, `'-3.25'`). Returns `null` for anything else,
 * including more than seven fractional digits, exponents, grouping separators,
 * `NaN`, `Infinity` and non-string input, so a malformed value can never be
 * silently rounded into a different amount.
 */
export function parseStellarAmount(raw: unknown): bigint | null {
  if (typeof raw !== 'string') return null;
  const match = AMOUNT_PATTERN.exec(raw.trim());
  if (!match) return null;
  const sign = match[1] ?? match[4] ?? '';
  const whole = match[2] ?? '0';
  const fraction = match[3] ?? match[5] ?? '';
  if (fraction.length > STELLAR_DECIMALS) return null;
  const stroops =
    BigInt(whole) * SCALE + BigInt((fraction + '0'.repeat(STELLAR_DECIMALS)).slice(0, 7) || '0');
  return sign === '-' ? -stroops : stroops;
}

export interface FormatStellarAmountOptions {
  /** Fewest fractional digits to print (0 to 7, default 0). */
  minDecimals?: number;
  /** Most fractional digits to print (0 to 7, default 7). Extra digits round half away from zero. */
  maxDecimals?: number;
  /** BCP 47 locale for digit grouping and the decimal separator. Omit for plain `1234.5`. */
  locale?: string;
  /** Drop trailing fractional zeros down to `minDecimals` (default true). */
  trimTrailingZeros?: boolean;
  /** Returned for input that is not a valid amount (default `'-'`). */
  fallback?: string;
}

function clampDecimals(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(STELLAR_DECIMALS, Math.max(0, Math.trunc(value)));
}

function localeParts(locale: string): { group: (whole: bigint) => string; decimal: string } {
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal =
    new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === 'decimal')
      ?.value ?? '.';
  // Intl formats a bigint exactly, so grouping never touches a float.
  return { group: (whole) => formatter.format(whole), decimal };
}

/** Formats an exact stroop count; see {@link formatStellarAmount} for the options. */
export function formatStroops(stroops: bigint, options: FormatStellarAmountOptions = {}): string {
  const maxDecimals = clampDecimals(options.maxDecimals, STELLAR_DECIMALS);
  const minDecimals = Math.min(clampDecimals(options.minDecimals, 0), maxDecimals);
  const trim = options.trimTrailingZeros ?? true;

  const negative = stroops < 0n;
  let magnitude = negative ? -stroops : stroops;

  // Round half away from zero to maxDecimals, still in integer stroops.
  const step = 10n ** BigInt(STELLAR_DECIMALS - maxDecimals);
  if (step > 1n) {
    const remainder = magnitude % step;
    magnitude -= remainder;
    if (remainder * 2n >= step) magnitude += step;
  }

  const whole = magnitude / SCALE;
  let fraction = (magnitude % SCALE)
    .toString()
    .padStart(STELLAR_DECIMALS, '0')
    .slice(0, maxDecimals);
  if (trim) {
    let end = fraction.length;
    while (end > minDecimals && fraction[end - 1] === '0') end -= 1;
    fraction = fraction.slice(0, end);
  }
  if (fraction.length < minDecimals) fraction = fraction.padEnd(minDecimals, '0');

  const parts = options.locale ? localeParts(options.locale) : null;
  const wholeText = parts ? parts.group(whole) : whole.toString();
  const separator = parts ? parts.decimal : '.';
  const sign = negative && magnitude !== 0n ? '-' : '';
  return `${sign}${wholeText}${fraction ? separator + fraction : ''}`;
}

/**
 * Formats a Stellar amount string exactly.
 *
 * `formatStellarAmount('10.0000000')` is `'10'`,
 * `formatStellarAmount('922337203685.4775807', { locale: 'en-US' })` is
 * `'922,337,203,685.4775807'`, and a malformed input returns `fallback`.
 */
export function formatStellarAmount(
  raw: unknown,
  options: FormatStellarAmountOptions = {},
): string {
  const stroops = parseStellarAmount(raw);
  if (stroops === null) return options.fallback ?? '-';
  return formatStroops(stroops, options);
}

/**
 * Orders two Stellar amount strings exactly, for `Array.prototype.sort`.
 *
 * Returns a negative number, zero or a positive number. A malformed amount
 * sorts after every valid one, and two malformed amounts compare equal, so a
 * bad record never breaks the sort.
 */
export function compareStellarAmounts(a: unknown, b: unknown): number {
  const left = parseStellarAmount(a);
  const right = parseStellarAmount(b);
  if (left === null || right === null) {
    if (left === null && right === null) return 0;
    return left === null ? 1 : -1;
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Converts an integer stroop count to an XLM display string:
 * `stroopsToDisplayXlm(1n)` is `'0.0000001'`, `stroopsToDisplayXlm('10000000')` is `'1'`.
 *
 * Accepts a `bigint`, a decimal integer string or a safe-integer `number`, and
 * throws a `RangeError` for anything else rather than display a rounded value.
 */
export function stroopsToDisplayXlm(
  stroops: bigint | string | number,
  options: FormatStellarAmountOptions = {},
): string {
  let value: bigint;
  if (typeof stroops === 'bigint') {
    value = stroops;
  } else if (typeof stroops === 'number') {
    if (!Number.isSafeInteger(stroops)) {
      throw new RangeError(`stroops must be a safe integer, got ${String(stroops)}`);
    }
    value = BigInt(stroops);
  } else if (typeof stroops === 'string' && /^[+-]?\d+$/.test(stroops.trim())) {
    value = BigInt(stroops.trim());
  } else {
    throw new RangeError(`stroops must be an integer, got ${JSON.stringify(stroops)}`);
  }
  return formatStroops(value, options);
}

/** True for a positive amount that fits in an int64 stroop count. */
export function isPositiveStellarAmount(raw: unknown): boolean {
  const stroops = parseStellarAmount(raw);
  return stroops !== null && stroops > 0n && stroops <= MAX_STELLAR_STROOPS;
}

/**
 * Shortens a Stellar key for display: `GABC...WXYZ`. Keys of 12 characters or
 * fewer are returned unchanged.
 */
export function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}
