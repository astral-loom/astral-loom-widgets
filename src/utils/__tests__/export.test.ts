import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  escapeCsvField,
  neutralizeCsvFormula,
  sanitizeExportFilename,
  serializeTransactionsToCsv,
  serializeTransactionsToJson,
  triggerBlobDownload,
  type ExportableTransactionRecord,
} from '../export';

describe('export utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('neutralizeCsvFormula', () => {
    it('neutralizes Excel formula-injection prefixes', () => {
      expect(neutralizeCsvFormula('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(neutralizeCsvFormula("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
      expect(neutralizeCsvFormula('-2+3+cmd')).toBe("'-2+3+cmd");
      expect(neutralizeCsvFormula('@SUM(1,2)')).toBe("'@SUM(1,2)");
      expect(neutralizeCsvFormula('\t=1+1')).toBe("'\t=1+1");
      expect(neutralizeCsvFormula('\r=1+1')).toBe("'\r=1+1");
    });

    it('preserves pure numeric amounts and dash placeholders by default', () => {
      expect(neutralizeCsvFormula('50.0000000')).toBe('50.0000000');
      expect(neutralizeCsvFormula('-12.5000000')).toBe('-12.5000000');
      expect(neutralizeCsvFormula('+100')).toBe('+100');
      expect(neutralizeCsvFormula('-')).toBe('-');
    });

    it('can neutralize numeric-looking strings when preserveNumeric is false', () => {
      expect(neutralizeCsvFormula('+123', { preserveNumeric: false })).toBe("'+123");
      expect(neutralizeCsvFormula('-123', { preserveNumeric: false })).toBe("'-123");
    });
  });

  describe('escapeCsvField', () => {
    it('quotes fields with commas, double quotes, and newlines per RFC-4180', () => {
      expect(escapeCsvField('hello, world')).toBe('"hello, world"');
      expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
      expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
      expect(escapeCsvField('line1\r\nline2')).toBe('"line1\r\nline2"');
      expect(escapeCsvField(null)).toBe('');
      expect(escapeCsvField(undefined)).toBe('');
    });
  });

  describe('serializeTransactionsToCsv & serializeTransactionsToJson', () => {
    const sampleRecords: ExportableTransactionRecord[] = [
      {
        id: '101',
        date: 'Oct 1, 2026, 10:00 AM',
        type: 'Receive',
        direction: 'in',
        amount: '50.0000000',
        asset: 'XLM',
        counterparty: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        transactionHash: 'a'.repeat(64),
        sourceAccount: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        pagingToken: '101',
        memo: '=HYPERLINK("http://evil.example","click")',
      },
      {
        id: '102',
        date: 'Oct 2, 2026, 11:00 AM',
        type: 'Send',
        direction: 'out',
        amount: '12.5000000',
        asset: 'USDC',
        counterparty: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBJ2A',
        transactionHash: 'b'.repeat(64),
        assetIssuer: 'GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCF7Q',
        memo: 'Invoice "42", urgent',
      },
    ];

    it('produces RFC-4180 CSV with CRLF endings, preserved signed amounts, and neutralized formulas', () => {
      const csv = serializeTransactionsToCsv(sampleRecords);
      const lines = csv.split('\r\n');
      expect(lines).toHaveLength(3);
      expect(lines[0]).toBe(
        'ID,Date,Type,Direction,Asset,Amount,Counterparty,Transaction Hash,Source Account,Asset Issuer,Paging Token,Memo',
      );
      expect(lines[1]).toContain(',50.0000000,');
      expect(lines[1]).toContain(`"'=HYPERLINK(""http://evil.example"",""click"")"`);
      expect(lines[2]).toContain(',-12.5000000,');
      expect(lines[2]).toContain('"Invoice ""42"", urgent"');
    });

    it('produces formatted JSON matching the records', () => {
      const json = serializeTransactionsToJson(sampleRecords);
      const parsed = JSON.parse(json) as ExportableTransactionRecord[];
      expect(parsed).toEqual(sampleRecords);
    });
  });

  describe('sanitizeExportFilename', () => {
    it('sanitizes unsafe characters and applies the requested extension', () => {
      expect(sanitizeExportFilename('my treasury/report.csv', 'csv')).toBe(
        'my-treasury-report.csv',
      );
      expect(sanitizeExportFilename('export.json', 'json')).toBe('export.json');
      expect(sanitizeExportFilename('   ', 'csv', 'fallback-name')).toBe('fallback-name.csv');
    });
  });

  describe('triggerBlobDownload', () => {
    it('creates an object URL, clicks a download anchor, and revokes the URL cleanly', () => {
      const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
      const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      triggerBlobDownload('col1,col2\r\n1,2', 'history.csv', 'text/csv;charset=utf-8');

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURL.mock.calls[0]?.[0];
      expect(blobArg).toBeInstanceOf(Blob);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
      expect(document.querySelector('a[download="history.csv"]')).toBeNull();
    });
  });
});
