import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MuxedAccountInput } from '../MuxedAccountInput';

const BASE = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const MUXED_ID_0 = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB5IG';
const MUXED_ID_42 = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';
const MUXED_ID_MAX = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB7777777777776NSK';
const MAX_ID = '18446744073709551615';

describe('MuxedAccountInput', () => {
  afterEach(() => {
    cleanup();
  });

  it('encodes a base account and ID into a muxed address and reports it', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Base account (G...)'), { target: { value: BASE } });
    fireEvent.change(screen.getByLabelText('Muxed ID'), { target: { value: '42' } });

    expect(screen.getByText(MUXED_ID_42)).toBeTruthy();
    expect(onChange).toHaveBeenLastCalledWith({
      muxedAddress: MUXED_ID_42,
      baseAccount: BASE,
      id: '42',
    });
  });

  it('encodes the boundary IDs 0 and the uint64 maximum exactly', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} initialBaseAccount={BASE} initialId="0" />);
    expect(screen.getByText(MUXED_ID_0)).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith({
      muxedAddress: MUXED_ID_0,
      baseAccount: BASE,
      id: '0',
    });

    fireEvent.change(screen.getByLabelText('Muxed ID'), { target: { value: MAX_ID } });
    expect(screen.getByText(MUXED_ID_MAX)).toBeTruthy();
    expect(onChange).toHaveBeenLastCalledWith({
      muxedAddress: MUXED_ID_MAX,
      baseAccount: BASE,
      id: MAX_ID,
    });
  });

  it('trims whitespace and normalises leading zeros in the ID', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Base account (G...)'), {
      target: { value: `  ${BASE}  ` },
    });
    fireEvent.change(screen.getByLabelText('Muxed ID'), { target: { value: ' 00042 ' } });

    expect(screen.getByText(MUXED_ID_42)).toBeTruthy();
    expect(onChange).toHaveBeenLastCalledWith({
      muxedAddress: MUXED_ID_42,
      baseAccount: BASE,
      id: '42',
    });
  });

  it('decodes a muxed address back into its base account and ID', () => {
    const onChange = vi.fn();
    render(
      <MuxedAccountInput
        onChange={onChange}
        defaultMode="decode"
        initialMuxedAddress={MUXED_ID_MAX}
      />,
    );

    expect(screen.getByText(BASE)).toBeTruthy();
    expect(screen.getByText(MAX_ID)).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith({
      muxedAddress: MUXED_ID_MAX,
      baseAccount: BASE,
      id: MAX_ID,
    });
  });

  it('shows a field error for an invalid base account and does not report a value', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} initialId="7" />);

    const baseInput = screen.getByLabelText('Base account (G...)');
    fireEvent.change(baseInput, { target: { value: MUXED_ID_42 } });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Base account must be a valid Stellar public key');
    expect(baseInput.getAttribute('aria-invalid')).toBe('true');
    expect(baseInput.getAttribute('aria-describedby')).toBe(alert.id);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows field errors for negative, fractional, non-numeric, and out-of-range IDs', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} initialBaseAccount={BASE} />);
    const idInput = screen.getByLabelText('Muxed ID');

    for (const bad of ['-1', '1.5', 'abc', '1e3', '+1']) {
      fireEvent.change(idInput, { target: { value: bad } });
      expect(screen.getByRole('alert').textContent).toContain('ID must be a whole number');
      expect(idInput.getAttribute('aria-invalid')).toBe('true');
    }

    fireEvent.change(idInput, { target: { value: '18446744073709551616' } });
    expect(screen.getByRole('alert').textContent).toContain('ID is out of range');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows a field error when the decode input is not a muxed address', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} defaultMode="decode" />);
    const muxedInput = screen.getByLabelText('Muxed address (M...)');

    fireEvent.change(muxedInput, { target: { value: BASE } });
    expect(screen.getByRole('alert').textContent).toContain(
      'Muxed address must be a valid SEP-0023 address',
    );
    expect(muxedInput.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(muxedInput, { target: { value: 'MNOTREAL' } });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps empty fields quiet, with no alert and no output', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy muxed address' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Base account (G...)'), { target: { value: BASE } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('switches tabs by click and carries the current value across', () => {
    const onChange = vi.fn();
    render(<MuxedAccountInput onChange={onChange} initialBaseAccount={BASE} initialId="42" />);

    const decodeTab = screen.getByRole('tab', { name: 'Decode' });
    fireEvent.click(decodeTab);
    expect(decodeTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Encode' }).getAttribute('aria-selected')).toBe('false');
    expect((screen.getByLabelText('Muxed address (M...)') as HTMLInputElement).value).toBe(
      MUXED_ID_42,
    );
    expect(screen.getByText(BASE)).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Encode' }));
    expect((screen.getByLabelText('Base account (G...)') as HTMLInputElement).value).toBe(BASE);
    expect((screen.getByLabelText('Muxed ID') as HTMLInputElement).value).toBe('42');
    expect(screen.getByText(MUXED_ID_42)).toBeTruthy();
    // Same value the whole time, so it is only reported once.
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('supports arrow, Home, and End keys on the tab list with roving tabindex', () => {
    render(<MuxedAccountInput initialBaseAccount={BASE} initialId="42" />);
    const encodeTab = screen.getByRole('tab', { name: 'Encode' });
    const decodeTab = screen.getByRole('tab', { name: 'Decode' });
    expect(encodeTab.tabIndex).toBe(0);
    expect(decodeTab.tabIndex).toBe(-1);

    encodeTab.focus();
    fireEvent.keyDown(encodeTab, { key: 'ArrowRight' });
    expect(decodeTab.getAttribute('aria-selected')).toBe('true');
    expect(decodeTab.tabIndex).toBe(0);
    expect(encodeTab.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(decodeTab);

    fireEvent.keyDown(decodeTab, { key: 'ArrowRight' });
    expect(encodeTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(encodeTab);

    fireEvent.keyDown(encodeTab, { key: 'ArrowLeft' });
    expect(decodeTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(decodeTab, { key: 'Home' });
    expect(encodeTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(encodeTab, { key: 'End' });
    expect(decodeTab.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(decodeTab, { key: 'Enter' });
    expect(decodeTab.getAttribute('aria-selected')).toBe('true');
  });

  it('copies the derived muxed address, and the decoded parts, to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<MuxedAccountInput initialBaseAccount={BASE} initialId="42" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy muxed address' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(MUXED_ID_42);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Decode' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy base account' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(BASE);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copy muxed ID' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('42');
    });
  });

  it('does not report the same value again on rerender', () => {
    const onChange = vi.fn();
    const view = render(
      <MuxedAccountInput onChange={onChange} initialBaseAccount={BASE} initialId="42" />,
    );
    view.rerender(
      <MuxedAccountInput onChange={onChange} initialBaseAccount={BASE} initialId="42" />,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('disables tabs, inputs, and copy buttons when disabled', () => {
    render(
      <MuxedAccountInput initialBaseAccount={BASE} initialId="42" disabled className="extra" />,
    );
    expect((screen.getByRole('tab', { name: 'Decode' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Base account (G...)') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Muxed ID') as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Copy muxed address' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('renders inside a dark theme container with the extra class applied', () => {
    const { container } = render(
      <div data-loom-theme="dark">
        <MuxedAccountInput className="my-muxed" />
      </div>,
    );
    const root = container.querySelector('.loom-muxed-input.my-muxed');
    expect(root).not.toBeNull();
    expect(root?.closest('[data-loom-theme="dark"]')).not.toBeNull();
  });
});
