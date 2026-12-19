import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { XdrDiffViewer, diffXdrEnvelopes } from '../XdrDiffViewer';

const SOURCE = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1));
const DESTINATION = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 2));

interface BuildOptions {
  fee?: string;
  memo?: string | null;
  amount?: string;
  sequence?: string;
  extraPayment?: boolean;
  sign?: boolean;
}

function buildEnvelope({
  fee = '100',
  memo = 'hello',
  amount = '12.3456789',
  sequence = '1234567890123456789',
  extraPayment = false,
  sign = false,
}: BuildOptions = {}): string {
  const account = new Account(SOURCE.publicKey(), sequence);
  const builder = new TransactionBuilder(account, {
    fee,
    networkPassphrase: Networks.TESTNET,
  }).addOperation(
    Operation.payment({
      destination: DESTINATION.publicKey(),
      asset: Asset.native(),
      amount,
    }),
  );
  if (extraPayment) {
    builder.addOperation(
      Operation.payment({
        destination: DESTINATION.publicKey(),
        asset: Asset.native(),
        amount: '1',
      }),
    );
  }
  if (memo !== null) builder.addMemo(Memo.text(memo));
  const tx = builder.setTimeout(0).build();
  if (sign) tx.sign(SOURCE);
  return tx.toEnvelope().toXDR('base64');
}

function rowFor(path: string): HTMLElement {
  const cell = screen.getByText(path);
  const row = cell.closest('tr');
  if (!row) throw new Error(`No table row for path ${path}`);
  return row;
}

describe('XdrDiffViewer (#90)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the Identical envelopes state with unchanged rows when envelopes match', () => {
    const envelope = buildEnvelope();
    render(<XdrDiffViewer leftXdr={envelope} rightXdr={envelope} />);

    expect(screen.getByRole('status').textContent).toContain('Identical envelopes');
    const feeRow = rowFor('tx.tx.fee');
    expect(feeRow.getAttribute('data-diff-kind')).toBe('unchanged');
    expect(within(feeRow).getByText('=')).toBeTruthy();
    expect(within(feeRow).getByText('Unchanged')).toBeTruthy();
    expect(document.querySelectorAll('[data-diff-kind="changed"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-diff-kind="added"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-diff-kind="removed"]')).toHaveLength(0);
  });

  it('highlights exact field paths that changed', () => {
    render(
      <XdrDiffViewer
        leftXdr={buildEnvelope({ fee: '100', memo: 'hello' })}
        rightXdr={buildEnvelope({ fee: '200', memo: 'goodbye' })}
        leftLabel="Unsigned"
        rightLabel="Proposed"
      />,
    );

    const feeRow = rowFor('tx.tx.fee');
    expect(feeRow.getAttribute('data-diff-kind')).toBe('changed');
    expect(within(feeRow).getByText('~')).toBeTruthy();
    expect(within(feeRow).getByText('Changed')).toBeTruthy();
    expect(within(feeRow).getByText('100')).toBeTruthy();
    expect(within(feeRow).getByText('200')).toBeTruthy();

    const memoRow = rowFor('tx.tx.memo.text');
    expect(memoRow.getAttribute('data-diff-kind')).toBe('changed');
    expect(within(memoRow).getByText('hello')).toBeTruthy();
    expect(within(memoRow).getByText('goodbye')).toBeTruthy();

    expect(screen.getByRole('columnheader', { name: 'Unsigned' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Proposed' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('2 changed');
    expect(screen.queryByText(/Identical envelopes/)).toBeNull();
  });

  it('onlyChanges hides unchanged rows', () => {
    render(
      <XdrDiffViewer
        leftXdr={buildEnvelope({ fee: '100' })}
        rightXdr={buildEnvelope({ fee: '300' })}
        onlyChanges
      />,
    );

    expect(rowFor('tx.tx.fee').getAttribute('data-diff-kind')).toBe('changed');
    expect(screen.queryByText('tx.tx.seq_num')).toBeNull();
    expect(document.querySelectorAll('[data-diff-kind="unchanged"]')).toHaveLength(0);
  });

  it('ignoreSignatures verifies an unsigned envelope against its signed counterpart', () => {
    const unsigned = buildEnvelope();
    const signed = buildEnvelope({ sign: true });

    const { rerender } = render(
      <XdrDiffViewer leftXdr={unsigned} rightXdr={signed} ignoreSignatures />,
    );
    expect(screen.getByRole('status').textContent).toContain('Identical envelopes');
    expect(screen.queryByText('tx.signatures[0].signature')).toBeNull();

    rerender(<XdrDiffViewer leftXdr={unsigned} rightXdr={signed} />);
    expect(screen.queryByText(/Identical envelopes/)).toBeNull();
    const hintRow = rowFor('tx.signatures[0].hint');
    expect(hintRow.getAttribute('data-diff-kind')).toBe('added');
    expect(within(hintRow).getByText('+')).toBeTruthy();
    expect(within(hintRow).getByText('Added')).toBeTruthy();
    expect(rowFor('tx.signatures[0].signature').getAttribute('data-diff-kind')).toBe('added');
  });

  it('reports added and removed operations at leaf paths', () => {
    const single = buildEnvelope();
    const double = buildEnvelope({ extraPayment: true });

    const { rerender } = render(<XdrDiffViewer leftXdr={single} rightXdr={double} />);
    const addedRow = rowFor('tx.tx.operations[1].body.payment.amount');
    expect(addedRow.getAttribute('data-diff-kind')).toBe('added');
    expect(within(addedRow).getByText('10000000')).toBeTruthy();

    rerender(<XdrDiffViewer leftXdr={double} rightXdr={single} />);
    const removedRow = rowFor('tx.tx.operations[1].body.payment.amount');
    expect(removedRow.getAttribute('data-diff-kind')).toBe('removed');
    expect(within(removedRow).getByText('-')).toBeTruthy();
    expect(within(removedRow).getByText('Removed')).toBeTruthy();
  });

  it('shows a per-side error banner for invalid left XDR only', () => {
    render(
      <XdrDiffViewer
        leftXdr="not-valid-xdr!!"
        rightXdr={buildEnvelope()}
        leftLabel="Before"
        rightLabel="After"
      />,
    );

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.textContent).toContain('Invalid Before XDR');
    expect(screen.queryByText(/Identical envelopes/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows both error banners when both sides are invalid, including empty input', () => {
    render(<XdrDiffViewer leftXdr="" rightXdr="AAAA" />);

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts[0]?.textContent).toContain('Invalid Left XDR');
    expect(alerts[0]?.textContent).toContain('empty');
    expect(alerts[1]?.textContent).toContain('Invalid Right XDR');
  });

  it('applies className and renders without act warnings', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(
      <XdrDiffViewer
        leftXdr={buildEnvelope({ fee: '100' })}
        rightXdr={buildEnvelope({ fee: '200' })}
        className="custom-diff"
      />,
    );

    expect(container.querySelector('.loom-xdr-diff.custom-diff')).toBeTruthy();
    const actWarnings = consoleError.mock.calls.filter((call) =>
      call.some((arg) => typeof arg === 'string' && arg.includes('act(')),
    );
    expect(actWarnings).toHaveLength(0);
  });
});

describe('diffXdrEnvelopes (#90)', () => {
  it('compares 64-bit fields at full precision with JSON-safe values', () => {
    const entries = diffXdrEnvelopes(
      buildEnvelope({ sequence: '1234567890123456789', amount: '922337203685.4775807' }),
      buildEnvelope({ sequence: '1234567890123456790', amount: '922337203685.4775806' }),
    );

    const seq = entries.find((entry) => entry.path === 'tx.tx.seq_num');
    expect(seq?.kind).toBe('changed');
    expect(seq?.leftValue).toBe('1234567890123456790');
    expect(seq?.rightValue).toBe('1234567890123456791');

    const amount = entries.find(
      (entry) => entry.path === 'tx.tx.operations[0].body.payment.amount',
    );
    expect(amount?.kind).toBe('changed');
    expect(amount?.leftValue).toBe('9223372036854775807');
    expect(amount?.rightValue).toBe('9223372036854775806');

    expect(() => JSON.stringify(entries)).not.toThrow();
  });

  it('strips signatures at any depth when ignoreSignatures is set', () => {
    const entries = diffXdrEnvelopes(buildEnvelope(), buildEnvelope({ sign: true }), {
      ignoreSignatures: true,
    });
    expect(entries.every((entry) => entry.kind === 'unchanged')).toBe(true);
    expect(entries.some((entry) => entry.path.includes('signature'))).toBe(false);
  });

  it('throws a side-labelled error for invalid XDR', () => {
    expect(() => diffXdrEnvelopes('nope!!', buildEnvelope())).toThrow(/Invalid left XDR/);
    expect(() => diffXdrEnvelopes(buildEnvelope(), 'nope!!')).toThrow(/Invalid right XDR/);
  });
});
