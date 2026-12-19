import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Keypair } from '@stellar/stellar-sdk';
import {
  BatchPaymentUploader,
  formatStroops,
  parseAmountToStroops,
  parseBatchInput,
  summarizeBatchRows,
  validateBatchRows,
  type BatchPaymentRow,
} from '../BatchPaymentUploader';

const DEST_A = Keypair.random().publicKey();
const DEST_B = Keypair.random().publicKey();
const ISSUER_USDC = Keypair.random().publicKey();

describe('BatchPaymentUploader', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('parses CSV with header detection and quoted fields and computes exact BigInt totals', async () => {
    const onConfirmBatch = vi.fn();
    render(<BatchPaymentUploader onConfirmBatch={onConfirmBatch} />);

    const csv = [
      '"destination","amount","assetCode","assetIssuer"',
      `"${DEST_A}","0.1","",""`,
      `"${DEST_B}","0.2","XLM",""`,
      `"${DEST_A}","12.3456789","USDC","${ISSUER_USDC}"`,
    ].join('\n');

    const textarea = screen.getByLabelText(/Or paste CSV \/ JSON rows/i);
    fireEvent.change(textarea, { target: { value: csv } });

    expect(screen.getByTestId('valid-count').textContent).toBe('3');
    expect(screen.getByTestId('invalid-count').textContent).toBe('0');
    expect(screen.getByTestId('chunk-count').textContent).toBe('1');

    const assetTotals = screen.getByTestId('asset-totals').textContent ?? '';
    expect(assetTotals).toContain('XLM');
    expect(assetTotals).toContain('0.3');
    expect(assetTotals).toContain('3000000 stroops');
    expect(assetTotals).toContain('USDC');
    expect(assetTotals).toContain('12.3456789');
    expect(assetTotals).toContain('123456789 stroops');

    const confirmBtn = screen.getByRole('button', {
      name: /Confirm Batch \(3\)/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(confirmBtn);
    });
    expect(onConfirmBatch).toHaveBeenCalledTimes(1);
    const submittedRows = onConfirmBatch.mock.calls[0][0] as BatchPaymentRow[];
    expect(submittedRows).toHaveLength(3);
    expect(submittedRows[0].stroops).toBe(1_000_000n);
    expect(submittedRows[1].stroops).toBe(2_000_000n);
    expect(submittedRows[2].stroops).toBe(123_456_789n);
    expect(submittedRows[2].assetCode).toBe('USDC');
    expect(submittedRows[2].assetIssuer).toBe(ISSUER_USDC);
  });

  it('parses JSON arrays and reports exact row numbers and validation reasons', async () => {
    const onConfirmBatch = vi.fn();
    render(<BatchPaymentUploader onConfirmBatch={onConfirmBatch} />);

    const json = JSON.stringify([
      { destination: DEST_A, amount: '10' },
      { destination: 'INVALID_STRKEY', amount: '5.12345678' },
      { destination: DEST_B, amount: '0', assetCode: 'USDC' },
      { destination: DEST_A, amount: '2', assetCode: 'XLM', assetIssuer: ISSUER_USDC },
    ]);

    const textarea = screen.getByLabelText(/Or paste CSV \/ JSON rows/i);
    fireEvent.change(textarea, { target: { value: json } });

    expect(screen.getByTestId('valid-count').textContent).toBe('1');
    expect(screen.getByTestId('invalid-count').textContent).toBe('3');

    const rows = screen.getAllByRole('row');
    // Header + 4 data rows
    expect(rows).toHaveLength(5);

    // Row 2: invalid StrKey + >7 decimals
    expect(rows[2].getAttribute('data-row-status')).toBe('invalid');
    expect(rows[2].textContent).toContain('2');
    expect(rows[2].textContent).toContain('Invalid Stellar destination StrKey.');
    expect(rows[2].textContent).toContain(
      'Amount must be a positive number with at most 7 decimal places.',
    );

    // Row 3: zero amount + missing non-native issuer
    expect(rows[3].getAttribute('data-row-status')).toBe('invalid');
    expect(rows[3].textContent).toContain('3');
    expect(rows[3].textContent).toContain(
      'Non-native asset "USDC" requires a valid issuer StrKey.',
    );

    // Row 4: native XLM with issuer
    expect(rows[4].getAttribute('data-row-status')).toBe('invalid');
    expect(rows[4].textContent).toContain('Native XLM payments must not specify an asset issuer.');

    // Confirm button is disabled until skipInvalid is checked
    const confirmBtn = screen.getByRole('button', {
      name: /Confirm Batch \(1\)/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const skipCheckbox = screen.getByLabelText(/Skip invalid rows \(3\)/i);
    fireEvent.click(skipCheckbox);
    expect(confirmBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(confirmBtn);
    });
    expect(onConfirmBatch).toHaveBeenCalledTimes(1);
    const submitted = onConfirmBatch.mock.calls[0][0] as BatchPaymentRow[];
    expect(submitted).toHaveLength(1);
    expect(submitted[0].destination).toBe(DEST_A);
    expect(submitted[0].stroops).toBe(100_000_000n);
  });

  it('respects skipInvalid prop when invalid rows are present', () => {
    const onConfirmBatch = vi.fn();
    render(<BatchPaymentUploader onConfirmBatch={onConfirmBatch} skipInvalid />);

    const csv = `${DEST_A},5\nBAD_KEY,10`;
    fireEvent.change(screen.getByLabelText(/Or paste CSV \/ JSON rows/i), {
      target: { value: csv },
    });

    const confirmBtn = screen.getByRole('button', {
      name: /Confirm Batch \(1\)/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
  });

  it('calculates exact chunk counts at 100 ops/tx boundaries', () => {
    const makeRows = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        rowNumber: i + 1,
        destination: DEST_A,
        amount: '1',
      }));

    expect(summarizeBatchRows(validateBatchRows(makeRows(0))).chunkCount).toBe(0);
    expect(summarizeBatchRows(validateBatchRows(makeRows(1))).chunkCount).toBe(1);
    expect(summarizeBatchRows(validateBatchRows(makeRows(100))).chunkCount).toBe(1);
    expect(summarizeBatchRows(validateBatchRows(makeRows(101))).chunkCount).toBe(2);
    expect(summarizeBatchRows(validateBatchRows(makeRows(250))).chunkCount).toBe(3);
  });

  it('loads a .csv file via file picker and rejects unsupported file types', async () => {
    render(<BatchPaymentUploader onConfirmBatch={vi.fn()} />);

    const fileInput = screen.getByLabelText('Choose CSV or JSON file') as HTMLInputElement;

    const badFile = new File(['hello'], 'payouts.txt', { type: 'text/plain' });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [badFile] } });
    });
    expect(screen.getByTestId('submit-error').textContent).toContain('Unsupported file type');

    const csvContent = `destination,amount\n${DEST_A},42.5`;
    const goodFile = new File([csvContent], 'payouts.csv', { type: 'text/csv' });
    await act(async () => {
      fireEvent.change(fileInput, { target: { files: [goodFile] } });
    });

    expect(screen.getByTestId('uploaded-filename').textContent).toContain('payouts.csv');
    expect(screen.getByTestId('valid-count').textContent).toBe('1');
  });

  it('shows parse error for malformed or non-array JSON', () => {
    render(<BatchPaymentUploader onConfirmBatch={vi.fn()} />);

    const textarea = screen.getByLabelText(/Or paste CSV \/ JSON rows/i);
    fireEvent.change(textarea, { target: { value: '{"destination": "abc"}' } });
    expect(screen.getByTestId('parse-error').textContent).toContain('must be an array');

    fireEvent.change(textarea, { target: { value: '[{"destination":' } });
    expect(screen.getByTestId('parse-error').textContent).toContain('Invalid JSON');
  });

  it('validates parseAmountToStroops and formatStroops helpers accurately', () => {
    expect(parseAmountToStroops('0.0000001')).toBe(1n);
    expect(parseAmountToStroops('100')).toBe(1_000_000_000n);
    expect(parseAmountToStroops('0')).toBeNull();
    expect(parseAmountToStroops('-5')).toBeNull();
    expect(parseAmountToStroops('1.12345678')).toBeNull();
    expect(formatStroops(1n)).toBe('0.0000001');
    expect(formatStroops(-1n)).toBe('-0.0000001');
    expect(formatStroops(123_450_000n)).toBe('12.345');
    expect(formatStroops(100_000_000n)).toBe('10');
    expect(parseBatchInput('').rows).toHaveLength(0);
    expect(parseBatchInput('   \n  ').rows).toHaveLength(0);
  });

  it('handles drag-and-drop JSON upload, keyboard dropzone trigger, and Clear button', async () => {
    render(<BatchPaymentUploader onConfirmBatch={vi.fn()} />);

    const dropzone = screen.getByRole('button', { name: /Upload CSV or JSON file/i });
    fireEvent.dragOver(dropzone);
    fireEvent.dragLeave(dropzone);

    const jsonContent = JSON.stringify([
      { address: DEST_A, amount: 15.5, asset_code: 'USDC', asset_issuer: ISSUER_USDC },
      'not-an-object',
    ]);
    const jsonFile = new File([jsonContent], 'payouts.json', { type: 'application/json' });

    await act(async () => {
      fireEvent.drop(dropzone, { dataTransfer: { files: [jsonFile] } });
    });

    expect(screen.getByTestId('uploaded-filename').textContent).toContain('payouts.json');
    expect(screen.getByTestId('valid-count').textContent).toBe('1');
    expect(screen.getByTestId('invalid-count').textContent).toBe('1');
    expect(screen.getByText('Row must be a JSON object.')).toBeDefined();

    // Keyboard activation on dropzone
    fireEvent.keyDown(dropzone, { key: 'Enter' });
    fireEvent.keyDown(dropzone, { key: ' ' });

    // Clear resets state
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByTestId('batch-summary')).toBeNull();
  });

  it('validates escaped CSV quotes, CRLF, missing fields, invalid asset codes and issuers, and submit errors', async () => {
    const onConfirmBatch = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockRejectedValueOnce('unknown');

    render(<BatchPaymentUploader onConfirmBatch={onConfirmBatch} skipInvalid />);

    const csv = [
      `"${DEST_A}","1.5","""BAD""","INVALID_ISSUER"`,
      `,10`,
      `${DEST_A},`,
      `${DEST_B},2,USDC,${ISSUER_USDC}`,
    ].join('\r\n');

    const textarea = screen.getByLabelText(/Or paste CSV \/ JSON rows/i);
    fireEvent.change(textarea, { target: { value: csv } });

    expect(screen.getByText('Asset code must be 1–12 alphanumeric characters.')).toBeDefined();
    expect(screen.getByText('Invalid asset issuer StrKey.')).toBeDefined();
    expect(screen.getByText('Destination StrKey is required.')).toBeDefined();
    expect(screen.getByText('Amount is required.')).toBeDefined();

    const confirmBtn = screen.getByRole('button', { name: /Confirm Batch \(1\)/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });
    expect(screen.getByTestId('submit-error').textContent).toContain('Network timeout');

    await act(async () => {
      fireEvent.click(confirmBtn);
    });
    expect(screen.getByTestId('submit-error').textContent).toContain(
      'Failed to submit batch payment.',
    );
  });
});
