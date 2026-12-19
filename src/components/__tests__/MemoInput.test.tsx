import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoInput, MemoInputValue, MemoType, getUtf8ByteLength, validateMemo } from '../MemoInput';

function ControlledMemo({
  initial,
  allowedTypes,
  required,
  onValidationChange,
}: {
  initial: MemoInputValue;
  allowedTypes?: MemoType[];
  required?: boolean;
  onValidationChange?: (isValid: boolean) => void;
}) {
  const [val, setVal] = useState<MemoInputValue>(initial);
  return (
    <MemoInput
      value={val}
      onChange={setVal}
      allowedTypes={allowedTypes}
      required={required}
      onValidationChange={onValidationChange}
    />
  );
}

describe('MemoInput', () => {
  afterEach(() => {
    cleanup();
  });

  it('counts multi-byte UTF-8 characters accurately and enforces the 28-byte limit', () => {
    const onValidationChange = vi.fn();
    render(
      <ControlledMemo
        initial={{ type: 'text', value: '🚀' }}
        onValidationChange={onValidationChange}
      />,
    );

    expect(getUtf8ByteLength('🚀')).toBe(4);
    expect(screen.getByText('4 / 28 bytes')).toBeTruthy();
    expect(onValidationChange).toHaveBeenLastCalledWith(true);

    const input = screen.getByLabelText('Stellar Memo value');
    // 7 rocket emojis = 28 UTF-8 bytes (exact max, JS .length = 14)
    fireEvent.change(input, { target: { value: '🚀🚀🚀🚀🚀🚀🚀' } });
    expect(screen.getByText('28 / 28 bytes')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(onValidationChange).toHaveBeenLastCalledWith(true);

    // 8 rocket emojis = 32 UTF-8 bytes (> 28, even though JS .length = 16)
    fireEvent.change(input, { target: { value: '🚀🚀🚀🚀🚀🚀🚀🚀' } });
    expect(screen.getByText('32 / 28 bytes')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('32 / 28 bytes');
    expect(input.getAttribute('aria-describedby')).toContain(alert.id);
    expect(onValidationChange).toHaveBeenLastCalledWith(false);
  });

  it('strictly validates uint64 bounds for MEMO_ID', () => {
    const onValidationChange = vi.fn();
    render(
      <ControlledMemo
        initial={{ type: 'id', value: '18446744073709551615' }}
        onValidationChange={onValidationChange}
      />,
    );

    const input = screen.getByLabelText('Stellar Memo value');
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(onValidationChange).toHaveBeenLastCalledWith(true);

    // Overflow by 1
    fireEvent.change(input, { target: { value: '18446744073709551616' } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('uint64 maximum');
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    // Non-numeric characters
    fireEvent.change(input, { target: { value: '-12' } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('digits only');
  });

  it('strictly validates 64-hex-char hashes for hash and return memo types', () => {
    const validHash = 'a'.repeat(64);
    const onValidationChange = vi.fn();
    render(
      <ControlledMemo
        initial={{ type: 'hash', value: validHash }}
        onValidationChange={onValidationChange}
      />,
    );

    const input = screen.getByLabelText('Stellar Memo value');
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(onValidationChange).toHaveBeenLastCalledWith(true);

    // Invalid hex character
    fireEvent.change(input, { target: { value: 'g'.repeat(64) } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('64 hexadecimal characters');
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    // Switch to return type and enter valid 64 hex
    fireEvent.change(screen.getByLabelText('Stellar Memo'), { target: { value: 'return' } });
    const returnInput = screen.getByLabelText('Stellar Memo value');
    fireEvent.change(returnInput, { target: { value: '0123456789abcdef'.repeat(4) } });
    expect(returnInput.getAttribute('aria-invalid')).toBe('false');
    expect(onValidationChange).toHaveBeenLastCalledWith(true);
  });

  it('enforces required memos and allowedTypes restrictions', () => {
    const onValidationChange = vi.fn();
    render(
      <ControlledMemo
        initial={{ type: 'none', value: '' }}
        allowedTypes={['none', 'text', 'id']}
        required
        onValidationChange={onValidationChange}
      />,
    );

    const select = screen.getByLabelText(/Stellar Memo/);
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('required');
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    // Disallowed type check via helper
    expect(
      validateMemo({ type: 'hash', value: 'a'.repeat(64) }, { allowedTypes: ['text'] }),
    ).toEqual({
      isValid: false,
      error: 'Memo type "hash" is not allowed.',
      byteLength: 0,
    });
  });
});
