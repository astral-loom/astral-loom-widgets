/**
 * Client-side RFC-4180 CSV and JSON export helpers for transaction history.
 */

export interface ExportableTransactionRecord {
  id: string;
  date: string;
  type: string;
  direction: 'in' | 'out' | 'neutral';
  amount: string;
  asset: string;
  counterparty: string;
  transactionHash?: string | undefined;
  sourceAccount?: string | undefined;
  pagingToken?: string | undefined;
  assetIssuer?: string | undefined;
  rawType?: string | undefined;
  memo?: string | undefined;
  memoType?: string | undefined;
}

const PURE_NUMERIC_PATTERN = /^[+-]?\d+(?:\.\d+)?$/;
const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula-injection payloads (leading `=`, `+`, `-`, `@`,
 * tab, or carriage return) by prefixing a single quote, while preserving pure
 * numeric values (such as `-12.5000000` or `+50.0000000`) and single-hyphen
 * placeholders (`-`).
 */
export function neutralizeCsvFormula(
  value: string,
  options: { preserveNumeric?: boolean } = {},
): string {
  const preserveNumeric = options.preserveNumeric ?? true;
  if (!value) return value;
  if (preserveNumeric && PURE_NUMERIC_PATTERN.test(value)) {
    return value;
  }
  if (value === '-') {
    return value;
  }
  if (FORMULA_PREFIX_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Formats a single field per RFC-4180, applying formula-injection neutralization
 * and quoting fields containing commas, double quotes, or line breaks.
 */
export function escapeCsvField(
  value: unknown,
  options: { preserveNumeric?: boolean } = {},
): string {
  if (value === null || value === undefined) return '';
  const raw = neutralizeCsvFormula(String(value), options);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

const CSV_HEADERS = [
  'ID',
  'Date',
  'Type',
  'Direction',
  'Asset',
  'Amount',
  'Counterparty',
  'Transaction Hash',
  'Source Account',
  'Asset Issuer',
  'Paging Token',
  'Memo',
] as const;

/**
 * Serializes transaction history records into an RFC-4180 CSV string
 * with `\r\n` line endings and neutralized untrusted text fields.
 */
export function serializeTransactionsToCsv(
  records: readonly ExportableTransactionRecord[],
): string {
  const lines: string[] = [CSV_HEADERS.join(',')];
  for (const record of records) {
    const signedAmount =
      record.amount === '-'
        ? '-'
        : record.direction === 'out' && !record.amount.startsWith('-')
          ? `-${record.amount}`
          : record.amount;

    const row = [
      escapeCsvField(record.id, { preserveNumeric: false }),
      escapeCsvField(record.date, { preserveNumeric: false }),
      escapeCsvField(record.type, { preserveNumeric: false }),
      escapeCsvField(record.direction, { preserveNumeric: false }),
      escapeCsvField(record.asset, { preserveNumeric: false }),
      escapeCsvField(signedAmount, { preserveNumeric: true }),
      escapeCsvField(record.counterparty, { preserveNumeric: false }),
      escapeCsvField(record.transactionHash ?? '', { preserveNumeric: false }),
      escapeCsvField(record.sourceAccount ?? '', { preserveNumeric: false }),
      escapeCsvField(record.assetIssuer ?? '', { preserveNumeric: false }),
      escapeCsvField(record.pagingToken ?? '', { preserveNumeric: false }),
      escapeCsvField(record.memo ?? '', { preserveNumeric: false }),
    ];
    lines.push(row.join(','));
  }
  return lines.join('\r\n');
}

/**
 * Serializes transaction history records into a formatted JSON string.
 */
export function serializeTransactionsToJson(
  records: readonly ExportableTransactionRecord[],
): string {
  return JSON.stringify(records, null, 2);
}

/**
 * Produces a safe download filename with the desired extension.
 */
export function sanitizeExportFilename(
  filename: string | undefined,
  extension: 'csv' | 'json' | 'svg' | 'png',
  fallbackBase = 'stellar-transactions',
): string {
  const cleaned = (filename ?? '')
    .trim()
    .replace(/\.(csv|json|svg|png)$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-');
  let start = 0;
  let end = cleaned.length;
  while (start < end && cleaned[start] === '-') start++;
  while (end > start && cleaned[end - 1] === '-') end--;
  const base = cleaned.slice(start, end) || fallbackBase;
  return `${base}.${extension}`;
}

/**
 * Triggers a client-side file download from a Blob and revokes the object URL
 * immediately afterward so no memory is leaked.
 */
export function triggerBlobDownload(content: BlobPart, filename: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  if (typeof URL.createObjectURL !== 'function') return;

  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;

  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
