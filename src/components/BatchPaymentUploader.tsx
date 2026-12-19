import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import './BatchPaymentUploader.css';

const STROOPS_PER_UNIT = 10_000_000n;
const MAX_DECIMAL_PLACES = 7;
const DEFAULT_MAX_OPS_PER_TX = 100;
const ASSET_CODE_REGEX = /^[A-Za-z0-9]{1,12}$/;
const POSITIVE_DECIMAL_REGEX = /^\d+(?:\.\d+)?$/;

export interface RawBatchPaymentRow {
  rowNumber: number;
  destination: string;
  amount: string;
  assetCode?: string | undefined;
  assetIssuer?: string | undefined;
  structuralError?: string | undefined;
}

export interface BatchPaymentRow {
  destination: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string | undefined;
  /** Exact amount in stroops (1 unit = 10_000_000n stroops) */
  stroops: bigint;
}

export interface ValidatedBatchRow {
  /** 1-based data row number */
  rowNumber: number;
  destination: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string | undefined;
  stroops?: bigint | undefined;
  errors: string[];
  isValid: boolean;
}

export interface AssetTotalSummary {
  assetKey: string;
  assetCode: string;
  assetIssuer?: string | undefined;
  totalStroops: bigint;
  formattedTotal: string;
  recipientCount: number;
}

export interface BatchPaymentSummary {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  chunkCount: number;
  assetTotals: AssetTotalSummary[];
}

export interface BatchParseResult {
  rows: RawBatchPaymentRow[];
  parseError: string | null;
}

export interface BatchPaymentUploaderProps {
  /** Called with valid recipient rows when confirmed */
  onConfirmBatch: (validRows: BatchPaymentRow[]) => Promise<void> | void;
  /** Allow confirming valid rows while skipping invalid rows */
  skipInvalid?: boolean;
  /** Disable all interactive controls */
  disabled?: boolean;
  /** Optional extra CSS class */
  className?: string;
  /** Optional heading override */
  title?: string;
  /** Maximum Stellar operations per transaction chunk (default: 100) */
  maxOpsPerTx?: number;
}

function isValidStellarDestination(key: string): boolean {
  return StrKey.isValidEd25519PublicKey(key) || StrKey.isValidMed25519PublicKey(key);
}

/**
 * Parses a decimal string with <= 7 fractional digits into exact BigInt stroops.
 * Returns null if the string is not a strictly positive <= 7-decimal number.
 */
export function parseAmountToStroops(raw: string): bigint | null {
  const trimmed = raw.trim();
  if (!POSITIVE_DECIMAL_REGEX.test(trimmed)) return null;

  const [wholePart = '0', fracPart = ''] = trimmed.split('.');
  if (fracPart.length > MAX_DECIMAL_PLACES) return null;

  const paddedFrac = fracPart.padEnd(MAX_DECIMAL_PLACES, '0');
  const stroops = BigInt(wholePart) * STROOPS_PER_UNIT + BigInt(paddedFrac);
  if (stroops <= 0n) return null;

  return stroops;
}

/**
 * Formats an exact BigInt stroop value into a human-readable decimal string.
 */
export function formatStroops(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_UNIT;
  const frac = (abs % STROOPS_PER_UNIT)
    .toString()
    .padStart(MAX_DECIMAL_PLACES, '0')
    .replace(/0+$/, '');
  const prefix = negative ? '-' : '';
  return frac ? `${prefix}${whole.toString()}.${frac}` : `${prefix}${whole.toString()}`;
}

function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let currentRecord: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRecord.push(currentField);
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      currentRecord.push(currentField);
      if (currentRecord.some((cell) => cell.trim() !== '')) {
        records.push(currentRecord);
      }
      currentRecord = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRecord.push(currentField);
  if (currentRecord.some((cell) => cell.trim() !== '')) {
    records.push(currentRecord);
  }

  return records;
}

function normalizeHeaderName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

const DESTINATION_HEADERS = new Set([
  'destination',
  'address',
  'recipient',
  'publickey',
  'account',
]);
const AMOUNT_HEADERS = new Set(['amount', 'value']);
const ASSET_CODE_HEADERS = new Set(['assetcode', 'asset', 'code']);
const ASSET_ISSUER_HEADERS = new Set(['assetissuer', 'issuer']);

export function parseCsvRows(text: string): BatchParseResult {
  const records = parseCsvRecords(text);
  const firstRow = records[0];
  if (!firstRow) {
    return { rows: [], parseError: null };
  }

  const firstNormalized = firstRow.map(normalizeHeaderName);
  const destIdx = firstNormalized.findIndex((h) => DESTINATION_HEADERS.has(h));
  const amountIdx = firstNormalized.findIndex((h) => AMOUNT_HEADERS.has(h));
  const hasHeader = destIdx !== -1 && amountIdx !== -1;

  const assetCodeIdx = hasHeader ? firstNormalized.findIndex((h) => ASSET_CODE_HEADERS.has(h)) : 2;
  const assetIssuerIdx = hasHeader
    ? firstNormalized.findIndex((h) => ASSET_ISSUER_HEADERS.has(h))
    : 3;

  const dataRecords = hasHeader ? records.slice(1) : records;
  const dIdx = hasHeader ? destIdx : 0;
  const aIdx = hasHeader ? amountIdx : 1;

  const rows: RawBatchPaymentRow[] = dataRecords.map((cols, index) => ({
    rowNumber: index + 1,
    destination: (cols[dIdx] ?? '').trim(),
    amount: (cols[aIdx] ?? '').trim(),
    assetCode: assetCodeIdx >= 0 ? (cols[assetCodeIdx] ?? '').trim() || undefined : undefined,
    assetIssuer: assetIssuerIdx >= 0 ? (cols[assetIssuerIdx] ?? '').trim() || undefined : undefined,
  }));

  return { rows, parseError: null };
}

export function parseJsonRows(text: string): BatchParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      rows: [],
      parseError: `Invalid JSON: ${err instanceof Error ? err.message : 'Unable to parse JSON.'}`,
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      rows: [],
      parseError: 'JSON input must be an array of recipient objects.',
    };
  }

  const rows: RawBatchPaymentRow[] = parsed.map((item, index) => {
    const rowNumber = index + 1;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        rowNumber,
        destination: '',
        amount: '',
        structuralError: 'Row must be a JSON object.',
      };
    }

    const rec = item as Record<string, unknown>;
    const toText = (val: unknown): string => {
      if (typeof val === 'string') return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
      return '';
    };

    const assetCodeRaw = toText(rec.assetCode ?? rec.asset_code ?? rec.asset);
    const assetIssuerRaw = toText(rec.assetIssuer ?? rec.asset_issuer ?? rec.issuer);

    return {
      rowNumber,
      destination: toText(rec.destination ?? rec.address ?? rec.recipient),
      amount: toText(rec.amount),
      assetCode: assetCodeRaw || undefined,
      assetIssuer: assetIssuerRaw || undefined,
    };
  });

  return { rows, parseError: null };
}

export function parseBatchInput(text: string): BatchParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { rows: [], parseError: null };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return parseJsonRows(trimmed);
  }

  return parseCsvRows(text);
}

export function validateBatchRows(rawRows: RawBatchPaymentRow[]): ValidatedBatchRow[] {
  return rawRows.map((row) => {
    const errors: string[] = [];

    if (row.structuralError) {
      errors.push(row.structuralError);
      return {
        rowNumber: row.rowNumber,
        destination: row.destination,
        amount: row.amount,
        assetCode: row.assetCode || 'XLM',
        assetIssuer: row.assetIssuer,
        errors,
        isValid: false,
      };
    }

    const destination = row.destination.trim();
    if (!destination) {
      errors.push('Destination StrKey is required.');
    } else if (!isValidStellarDestination(destination)) {
      errors.push('Invalid Stellar destination StrKey.');
    }

    const amount = row.amount.trim();
    let stroops: bigint | undefined;
    if (!amount) {
      errors.push('Amount is required.');
    } else {
      const parsedStroops = parseAmountToStroops(amount);
      if (parsedStroops === null) {
        errors.push('Amount must be a positive number with at most 7 decimal places.');
      } else {
        stroops = parsedStroops;
      }
    }

    const rawCode = row.assetCode?.trim() ?? '';
    const rawIssuer = row.assetIssuer?.trim() ?? '';
    const isNative =
      rawCode === '' || rawCode.toLowerCase() === 'native' || rawCode.toUpperCase() === 'XLM';

    let assetCode = 'XLM';
    let assetIssuer: string | undefined;

    if (isNative) {
      if (rawIssuer) {
        errors.push('Native XLM payments must not specify an asset issuer.');
        assetIssuer = rawIssuer;
      }
    } else {
      assetCode = rawCode;
      assetIssuer = rawIssuer || undefined;
      if (!ASSET_CODE_REGEX.test(assetCode)) {
        errors.push('Asset code must be 1–12 alphanumeric characters.');
      }
      if (!rawIssuer) {
        errors.push(`Non-native asset "${assetCode}" requires a valid issuer StrKey.`);
      } else if (!StrKey.isValidEd25519PublicKey(rawIssuer)) {
        errors.push('Invalid asset issuer StrKey.');
      }
    }

    return {
      rowNumber: row.rowNumber,
      destination,
      amount,
      assetCode,
      assetIssuer,
      stroops: errors.length === 0 ? stroops : undefined,
      errors,
      isValid: errors.length === 0,
    };
  });
}

export function summarizeBatchRows(
  rows: ValidatedBatchRow[],
  maxOpsPerTx = DEFAULT_MAX_OPS_PER_TX,
): BatchPaymentSummary {
  let validCount = 0;
  let invalidCount = 0;
  const totalsMap = new Map<string, AssetTotalSummary>();

  for (const row of rows) {
    if (!row.isValid || row.stroops === undefined) {
      invalidCount += 1;
      continue;
    }

    validCount += 1;
    const assetKey = row.assetIssuer ? `${row.assetCode}:${row.assetIssuer}` : row.assetCode;
    const existing = totalsMap.get(assetKey);
    if (existing) {
      existing.totalStroops += row.stroops;
      existing.formattedTotal = formatStroops(existing.totalStroops);
      existing.recipientCount += 1;
    } else {
      totalsMap.set(assetKey, {
        assetKey,
        assetCode: row.assetCode,
        assetIssuer: row.assetIssuer,
        totalStroops: row.stroops,
        formattedTotal: formatStroops(row.stroops),
        recipientCount: 1,
      });
    }
  }

  const safeMaxOps = Math.max(1, maxOpsPerTx);
  const chunkCount = validCount === 0 ? 0 : Math.ceil(validCount / safeMaxOps);

  return {
    totalRows: rows.length,
    validCount,
    invalidCount,
    chunkCount,
    assetTotals: Array.from(totalsMap.values()),
  };
}

function truncateKey(key: string): string {
  if (key.length <= 12) return key;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function BatchPaymentUploader({
  onConfirmBatch,
  skipInvalid = false,
  disabled = false,
  className = '',
  title = 'Batch Payment Uploader',
  maxOpsPerTx = DEFAULT_MAX_OPS_PER_TX,
}: BatchPaymentUploaderProps) {
  const fileInputId = useId();
  const textareaId = useId();
  const skipCheckboxId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawInput, setRawInput] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [skipInvalidChecked, setSkipInvalidChecked] = useState(skipInvalid);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setSkipInvalidChecked(skipInvalid);
  }, [skipInvalid]);

  const parsed = useMemo(() => parseBatchInput(rawInput), [rawInput]);
  const validatedRows = useMemo(() => validateBatchRows(parsed.rows), [parsed.rows]);
  const summary = useMemo(
    () => summarizeBatchRows(validatedRows, maxOpsPerTx),
    [validatedRows, maxOpsPerTx],
  );

  const validPaymentRows = useMemo<BatchPaymentRow[]>(
    () =>
      validatedRows
        .filter(
          (row): row is ValidatedBatchRow & { stroops: bigint } =>
            row.isValid && row.stroops !== undefined,
        )
        .map((row) => ({
          destination: row.destination,
          amount: row.amount,
          assetCode: row.assetCode,
          assetIssuer: row.assetIssuer,
          stroops: row.stroops,
        })),
    [validatedRows],
  );

  const canConfirm =
    !disabled &&
    !isSubmitting &&
    !parsed.parseError &&
    summary.validCount > 0 &&
    (summary.invalidCount === 0 || skipInvalidChecked);

  const readFile = async (file: File) => {
    setSubmitError(null);
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.json')) {
      setSubmitError('Unsupported file type. Please upload a .csv or .json file.');
      return;
    }

    try {
      const text = await file.text();
      setFileName(file.name);
      setRawInput(text);
    } catch {
      setSubmitError('Failed to read the selected file.');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void readFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || isSubmitting) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void readFile(file);
    }
  };

  const handleDropzoneKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || isSubmitting) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInputRef.current?.click();
    }
  };

  const handleClear = () => {
    setRawInput('');
    setFileName(null);
    setSubmitError(null);
  };

  const handleConfirm = async () => {
    if (!canConfirm) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onConfirmBatch(validPaymentRows);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit batch payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={`loom-batch-uploader ${className}`.trim()} aria-label={title}>
      <div className="loom-batch-header">
        <h3>{title}</h3>
        {fileName && (
          <span className="loom-batch-dropzone-hint" data-testid="uploaded-filename">
            Loaded: {fileName}
          </span>
        )}
      </div>

      <div
        role="button"
        tabIndex={disabled || isSubmitting ? -1 : 0}
        aria-disabled={disabled || isSubmitting}
        aria-label="Upload CSV or JSON file"
        className={`loom-batch-dropzone${isDragging ? ' loom-batch-dropzone--dragging' : ''}${
          disabled || isSubmitting ? ' loom-batch-dropzone--disabled' : ''
        }`}
        onClick={() => {
          if (!disabled && !isSubmitting) {
            fileInputRef.current?.click();
          }
        }}
        onKeyDown={handleDropzoneKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !isSubmitting) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <span className="loom-batch-dropzone-title">
          Drag and drop a .csv or .json file, or click to browse
        </span>
        <span className="loom-batch-dropzone-hint">
          Columns: destination, amount, assetCode (optional), assetIssuer (optional)
        </span>
        <input
          ref={fileInputRef}
          id={fileInputId}
          type="file"
          accept=".csv,.json,text/csv,application/json"
          className="loom-batch-file-input"
          disabled={disabled || isSubmitting}
          onClick={(e) => e.stopPropagation()}
          onChange={handleFileChange}
          aria-label="Choose CSV or JSON file"
        />
      </div>

      <div className="loom-batch-paste-group">
        <label htmlFor={textareaId}>Or paste CSV / JSON rows</label>
        <textarea
          id={textareaId}
          className="loom-batch-textarea"
          value={rawInput}
          disabled={disabled || isSubmitting}
          onChange={(e) => {
            setRawInput(e.target.value);
            setSubmitError(null);
          }}
          placeholder={'destination,amount,assetCode,assetIssuer\nG...,10.5\nG...,25,USDC,G...'}
          aria-invalid={Boolean(parsed.parseError)}
        />
      </div>

      {parsed.parseError && (
        <div role="alert" className="loom-batch-alert" data-testid="parse-error">
          {parsed.parseError}
        </div>
      )}

      {submitError && (
        <div role="alert" className="loom-batch-alert" data-testid="submit-error">
          {submitError}
        </div>
      )}

      {summary.totalRows > 0 && (
        <>
          <div className="loom-batch-summary" aria-live="polite" data-testid="batch-summary">
            <div className="loom-batch-stat loom-batch-stat--valid">
              <span className="loom-batch-stat-label">Valid Recipients</span>
              <span className="loom-batch-stat-value" data-testid="valid-count">
                {summary.validCount}
              </span>
            </div>
            <div
              className={`loom-batch-stat${
                summary.invalidCount > 0 ? ' loom-batch-stat--invalid' : ''
              }`}
            >
              <span className="loom-batch-stat-label">Invalid Rows</span>
              <span className="loom-batch-stat-value" data-testid="invalid-count">
                {summary.invalidCount}
              </span>
            </div>
            <div className="loom-batch-stat">
              <span className="loom-batch-stat-label">Est. Tx Chunks</span>
              <span className="loom-batch-stat-value" data-testid="chunk-count">
                {summary.chunkCount}
              </span>
            </div>
          </div>

          {summary.assetTotals.length > 0 && (
            <div className="loom-batch-asset-totals" data-testid="asset-totals">
              {summary.assetTotals.map((asset) => (
                <div key={asset.assetKey} className="loom-batch-asset-pill">
                  <span className="loom-batch-asset-code">
                    {asset.assetCode}
                    {asset.assetIssuer ? ` (${truncateKey(asset.assetIssuer)})` : ''}
                  </span>
                  <span className="loom-batch-asset-amount">{asset.formattedTotal}</span>
                  <span className="loom-batch-asset-stroops">
                    ({asset.totalStroops.toString()} stroops)
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="loom-batch-table-wrapper">
            <table className="loom-batch-table" aria-label="Batch payment preview">
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Destination</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Asset</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {validatedRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={row.isValid ? undefined : 'loom-batch-row--invalid'}
                    data-row-status={row.isValid ? 'valid' : 'invalid'}
                  >
                    <td>{row.rowNumber}</td>
                    <td className="loom-batch-mono">{row.destination || '—'}</td>
                    <td className="loom-batch-mono">{row.amount || '—'}</td>
                    <td>
                      {row.assetCode}
                      {row.assetIssuer ? ` (${truncateKey(row.assetIssuer)})` : ''}
                    </td>
                    <td>
                      {row.isValid ? (
                        <span className="loom-batch-badge loom-batch-badge--valid">Valid</span>
                      ) : (
                        <>
                          <span className="loom-batch-badge loom-batch-badge--invalid">
                            Invalid
                          </span>
                          <ul className="loom-batch-error-list">
                            {row.errors.map((err, idx) => (
                              <li key={idx}>{err}</li>
                            ))}
                          </ul>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="loom-batch-footer">
        {summary.invalidCount > 0 && (
          <label htmlFor={skipCheckboxId} className="loom-batch-checkbox">
            <input
              id={skipCheckboxId}
              type="checkbox"
              checked={skipInvalidChecked}
              disabled={disabled || isSubmitting}
              onChange={(e) => setSkipInvalidChecked(e.target.checked)}
            />
            Skip invalid rows ({summary.invalidCount})
          </label>
        )}

        <div className="loom-batch-actions">
          <button
            type="button"
            className="loom-batch-btn"
            onClick={handleClear}
            disabled={disabled || isSubmitting || !rawInput}
          >
            Clear
          </button>
          <button
            type="button"
            className="loom-batch-btn loom-batch-btn--primary"
            onClick={() => void handleConfirm()}
            disabled={!canConfirm}
          >
            {isSubmitting ? 'Confirming...' : `Confirm Batch (${summary.validCount})`}
          </button>
        </div>
      </div>
    </section>
  );
}
