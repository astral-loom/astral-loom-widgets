import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyableCodeBlock } from '../components/CopyableCodeBlock';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('CopyableCodeBlock', () => {
  it('renders code with title, language label and byte/character badge', () => {
    render(<CopyableCodeBlock code="AAAA" language="xdr" title="Envelope XDR" />);
    expect(screen.getByText('Envelope XDR')).toBeTruthy();
    expect(screen.getByText('AAAA')).toBeTruthy();
    expect(screen.getByText('4 B · 4 chars')).toBeTruthy();
  });

  it('counts UTF-8 bytes separately from characters', () => {
    render(<CopyableCodeBlock code="é" language="json" />);
    expect(screen.getByText('2 B · 1 chars')).toBeTruthy();
  });

  it('copies the full code and announces via aria-live, then resets', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<CopyableCodeBlock code="line1\nline2" maxLines={1} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(writeText).toHaveBeenCalledWith('line1\\nline2');
    expect(screen.getByRole('status').textContent).toBe('Copied to clipboard');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('cleans up the copy timeout on unmount', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    const { unmount } = render(<CopyableCodeBlock code="AAAA" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
  });

  it('toggles word wrap with aria-pressed', () => {
    const { container } = render(<CopyableCodeBlock code={'A'.repeat(500)} />);
    const toggle = screen.getByRole('button', { name: 'Wrap' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.loom-code-block-pre-wrap')).not.toBeNull();
  });

  it('honors defaultWrap', () => {
    render(<CopyableCodeBlock code="AAAA" defaultWrap />);
    expect(screen.getByRole('button', { name: 'Wrap' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('collapses beyond maxLines behind Expand/Collapse', () => {
    const { container } = render(
      <CopyableCodeBlock code={'a\nb\nc\nd'} language="bash" maxLines={2} />,
    );
    const codeText = () => container.querySelector('code')?.textContent;
    expect(codeText()).toBe('a\nb');
    const expand = screen.getByRole('button', { name: 'Expand' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);
    expect(codeText()).toBe('a\nb\nc\nd');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(codeText()).toBe('a\nb');
  });

  it('shows no Expand button when lines fit within maxLines', () => {
    render(<CopyableCodeBlock code="only" maxLines={5} />);
    expect(screen.queryByRole('button', { name: 'Expand' })).toBeNull();
  });
});
