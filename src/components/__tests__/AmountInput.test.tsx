import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AmountInput } from '../AmountInput';

const issuer = 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV';

function paste(input: HTMLElement, text: string) {
  fireEvent.paste(input, {
    clipboardData: { getData: () => text },
  });
}

describe('AmountInput', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a labelled text input with a decimal keyboard hint and asset suffix', () => {
    render(<AmountInput assetCode="XLM" />);
    const input = screen.getByLabelText('Amount in XLM') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.getAttribute('inputmode')).toBe('decimal');
    expect(input.placeholder).toBe('0.0000000');
    expect(screen.getByText('XLM')).toBeTruthy();
    // Suffix by default: the badge comes after the field in the DOM.
    const badge = screen.getByText('XLM');
    expect(input.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use maximum amount' })).toBeNull();
  });

  it('renders the asset badge as a prefix and hides the native label for issued XLM', () => {
    render(<AmountInput assetCode="XLM" assetIssuer={issuer} assetPosition="prefix" />);
    const input = screen.getByLabelText('Amount in XLM');
    const badge = screen.getByText('XLM');
    expect(badge.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Native')).toBeNull();
  });

  it('accepts normal typing and reports the amount string', () => {
    const onChange = vi.fn();
    render(<AmountInput onChange={onChange} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.change(input, { target: { value: '12.5' } });
    fireEvent.change(input, { target: { value: '12.5000000' } });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: '.5' } });

    expect(onChange.mock.calls).toEqual([['12'], ['12.5'], ['12.5000000'], [''], ['.5']]);
    expect(input.value).toBe('.5');
  });

  it('blocks e, E, +, -, letters, a second dot and digits past maxDecimals', () => {
    const onChange = vi.fn();
    render(<AmountInput defaultValue="1.1234567" onChange={onChange} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;

    for (const invalid of ['1e5', '1E5', '+1', '-1', 'abc', '1.2.3', '1,000', '1.12345678']) {
      fireEvent.change(input, { target: { value: invalid } });
      expect(input.value).toBe('1.1234567');
    }
    expect(onChange).not.toHaveBeenCalled();

    for (const key of ['e', 'E', '+', '-']) {
      expect(fireEvent.keyDown(input, { key })).toBe(false);
    }
    expect(fireEvent.keyDown(input, { key: '5' })).toBe(true);
  });

  it('honours a custom maxDecimals, including zero', () => {
    const onChange = vi.fn();
    render(<AmountInput maxDecimals={2} onChange={onChange} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(input.placeholder).toBe('0.00');

    fireEvent.change(input, { target: { value: '1.234' } });
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '1.23' } });
    expect(input.value).toBe('1.23');
    expect(onChange).toHaveBeenCalledTimes(1);

    cleanup();
    render(<AmountInput maxDecimals={0} />);
    const whole = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(whole.placeholder).toBe('0');
    fireEvent.change(whole, { target: { value: '10.0' } });
    fireEvent.change(whole, { target: { value: '10.' } });
    expect(whole.value).toBe('');
    fireEvent.change(whole, { target: { value: '10' } });
    expect(whole.value).toBe('10');
  });

  it('stays controlled when a value prop is supplied', () => {
    const onChange = vi.fn();
    render(<AmountInput value="5" onChange={onChange} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '6' } });
    expect(onChange).toHaveBeenCalledWith('6');
    expect(input.value).toBe('5');
  });

  it('fits defaultValue into maxDecimals and drops invalid defaults', () => {
    render(<AmountInput defaultValue="1.123456789" />);
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('1.1234567');

    cleanup();
    render(<AmountInput defaultValue="not-a-number" />);
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('');
  });

  it('pastes copied balances cleanly and truncates excess decimals', () => {
    const onChange = vi.fn();
    render(<AmountInput onChange={onChange} />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    input.focus();

    paste(input, '$1,000.50');
    expect(input.value).toBe('1000.50');
    expect(onChange).toHaveBeenLastCalledWith('1000.50');

    cleanup();
    render(<AmountInput />);
    const second = screen.getByLabelText('Amount') as HTMLInputElement;
    paste(second, ' 2.123456789 ');
    expect(second.value).toBe('2.1234567');
  });

  it('rejects pasted scientific notation, signs and letters', () => {
    render(<AmountInput defaultValue="3" />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;

    for (const invalid of ['1e5', '-4', '+4', 'four']) {
      paste(input, invalid);
      expect(input.value).toBe('3');
    }
  });

  it('inserts a paste at the cursor, replacing the selection', () => {
    render(<AmountInput defaultValue="12" />);
    const input = screen.getByLabelText('Amount') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(1, 2);

    paste(input, '3.5');
    expect(input.value).toBe('13.5');
  });

  it('fills the exact maxAmount from the Max button and focuses the field', () => {
    const onChange = vi.fn();
    render(<AmountInput assetCode="XLM" maxAmount="100.5000000" onChange={onChange} />);
    const input = screen.getByLabelText('Amount in XLM') as HTMLInputElement;
    const maxButton = screen.getByRole('button', { name: 'Use maximum amount' });
    expect(maxButton.textContent).toBe('Max');
    expect((maxButton as HTMLButtonElement).type).toBe('button');

    fireEvent.click(maxButton);
    expect(input.value).toBe('100.5000000');
    expect(onChange).toHaveBeenCalledWith('100.5000000');
    expect(document.activeElement).toBe(input);
    expect((maxButton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disables Max at the maximum, truncates an over-precise max and hides it for invalid max', () => {
    render(<AmountInput defaultValue="10.0" maxAmount="10.0000000" />);
    expect(
      (screen.getByRole('button', { name: 'Use maximum amount' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    cleanup();
    render(<AmountInput maxAmount="1.123456789" />);
    fireEvent.click(screen.getByRole('button', { name: 'Use maximum amount' }));
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('1.1234567');

    cleanup();
    render(<AmountInput maxAmount="lots" />);
    expect(screen.queryByRole('button', { name: 'Use maximum amount' })).toBeNull();
  });

  it('compares against maxAmount with exact BigInt precision past float range', () => {
    // One stroop either side of a balance floats cannot represent.
    const maxAmount = '9007199254740993.0000001';
    render(<AmountInput defaultValue="9007199254740993.0000000" maxAmount={maxAmount} />);
    expect(screen.queryByRole('alert')).toBeNull();

    cleanup();
    render(<AmountInput defaultValue={maxAmount} maxAmount={maxAmount} />);
    expect(screen.queryByRole('alert')).toBeNull();

    cleanup();
    render(<AmountInput defaultValue="9007199254740993.0000002" maxAmount={maxAmount} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(`Amount must not exceed ${maxAmount}.`);
    const input = screen.getByLabelText('Amount');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain(alert.id);
  });

  it('validates the minimum and a positive amount, while allowing zero when min is zero', () => {
    render(<AmountInput defaultValue="1.4999999" minAmount="1.5" />);
    expect(screen.getByRole('alert').textContent).toBe('Amount must be at least 1.5.');

    cleanup();
    render(<AmountInput defaultValue="1.5" minAmount="1.5" />);
    expect(screen.queryByRole('alert')).toBeNull();

    cleanup();
    render(<AmountInput defaultValue="0" />);
    expect(screen.getByRole('alert').textContent).toBe('Amount must be greater than 0.');

    cleanup();
    render(<AmountInput defaultValue="0" minAmount="0" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('flags controlled values that are not plain decimals or exceed maxDecimals', () => {
    render(<AmountInput value="1e5" />);
    expect(screen.getByRole('alert').textContent).toBe('Enter a valid amount.');

    cleanup();
    render(<AmountInput value="1.12345678" />);
    expect(screen.getByRole('alert').textContent).toBe('Amount can have at most 7 decimal places.');
  });

  it('shows a live fiat preview formatted with Intl.NumberFormat', () => {
    const { rerender } = render(<AmountInput value="10" fiatRate={2.5} locale="en-US" />);
    expect(screen.getByText('≈ $25.00')).toBeTruthy();
    const input = screen.getByLabelText('Amount');
    expect(input.getAttribute('aria-describedby')).toContain(screen.getByText('≈ $25.00').id);

    rerender(<AmountInput value="20" fiatRate={2.5} locale="en-US" />);
    expect(screen.getByText('≈ $50.00')).toBeTruthy();

    rerender(<AmountInput value="10" fiatRate={2.5} fiatCurrency="EUR" locale="en-US" />);
    expect(screen.getByText('≈ €25.00')).toBeTruthy();
  });

  it('previews zero for an empty amount and hides the preview without a usable rate', () => {
    const { rerender } = render(<AmountInput fiatRate={2.5} locale="en-US" />);
    expect(screen.getByText('≈ $0.00')).toBeTruthy();

    rerender(<AmountInput value="10" locale="en-US" />);
    expect(screen.queryByText(/≈/)).toBeNull();

    rerender(<AmountInput value="10" fiatRate={-1} locale="en-US" />);
    expect(screen.queryByText(/≈/)).toBeNull();

    rerender(<AmountInput value="10" fiatRate={Number.NaN} locale="en-US" />);
    expect(screen.queryByText(/≈/)).toBeNull();
  });

  it('falls back to a plain fiat string for an unknown currency code', () => {
    render(<AmountInput value="10" fiatRate={2.5} fiatCurrency="US" locale="en-US" />);
    expect(screen.getByText('≈ US 25.00')).toBeTruthy();
  });

  it('shows helper text, lets an external error win, and wires up describedby', () => {
    const { rerender } = render(<AmountInput helperText="Leave enough XLM for fees." />);
    const helper = screen.getByText('Leave enough XLM for fees.');
    expect(screen.getByLabelText('Amount').getAttribute('aria-describedby')).toContain(helper.id);

    rerender(
      <AmountInput
        defaultValue="0"
        helperText="Leave enough XLM for fees."
        error="That account cannot receive this asset."
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('That account cannot receive this asset.');
    expect(screen.queryByText('Leave enough XLM for fees.')).toBeNull();
  });

  it('supports disabled, required, custom label, id, name, placeholder and class', () => {
    const { container } = render(
      <AmountInput
        id="send-amount"
        name="amount"
        label="Send"
        placeholder="0.00"
        className="send-field"
        maxAmount="10"
        required
        disabled
      />,
    );
    const input = screen.getByLabelText(/Send/) as HTMLInputElement;
    expect(input.id).toBe('send-amount');
    expect(input.name).toBe('amount');
    expect(input.placeholder).toBe('0.00');
    expect(input.required).toBe(true);
    expect(input.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Use maximum amount' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(container.querySelector('.loom-amount-input.send-field')).toBeTruthy();
    expect(container.querySelector('.loom-amount-field--disabled')).toBeTruthy();
  });

  it('renders inside a dark theme container', () => {
    render(
      <div data-loom-theme="dark">
        <AmountInput assetCode="XLM" maxAmount="5" fiatRate={0.5} locale="en-US" />
      </div>,
    );
    const input = screen.getByLabelText('Amount in XLM');
    expect(input.closest('[data-loom-theme="dark"]')).toBeTruthy();
    expect(screen.getByText('≈ $0.00')).toBeTruthy();
  });
});
