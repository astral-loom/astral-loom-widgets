import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CopyButton,
  EmptyState,
  Heading,
  Skeleton,
  StatusBadge,
  TruncatedKey,
  truncateKey,
} from '../index';

describe('Shared UI primitives (#120)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([1, 2, 3, 4, 5, 6] as const)('renders Heading level %i with matching tag', (level) => {
    const { container } = render(<Heading level={level}>Section title</Heading>);
    const heading = container.querySelector('.loom-heading');

    expect(heading?.tagName).toBe(`H${level}`);
  });

  describe('truncateKey & TruncatedKey', () => {
    it('returns short strings unchanged and truncates long keys', () => {
      expect(truncateKey('SHORTKEY')).toBe('SHORTKEY');
      expect(truncateKey('123456789012')).toBe('123456789012');
      expect(truncateKey('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF')).toBe(
        'GAAA...AWHF',
      );
      expect(truncateKey('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', 6, 6)).toBe(
        'GAAAAA...AAAWHF',
      );
      expect(truncateKey('ABCDEFGHIJKLMNOP', 4, 0, 8)).toBe('ABCD...');
    });

    it('renders TruncatedKey with full value in title and supports custom tag', () => {
      const key = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
      render(<TruncatedKey value={key} as="code" startChars={6} endChars={6} />);
      const el = screen.getByTitle(key);
      expect(el.tagName).toBe('CODE');
      expect(el.textContent).toBe('GAAAAA...AAAWHF');
    });
  });

  describe('CopyButton', () => {
    it('copies text, announces via aria-live, and resets after delay', async () => {
      vi.useFakeTimers();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      const onCopied = vi.fn();

      render(<CopyButton value="GABC123" resetDelayMs={1000} onCopied={onCopied} />);
      const btn = screen.getByRole('button', { name: 'Copy to clipboard' });

      await act(async () => {
        fireEvent.click(btn);
      });

      expect(writeText).toHaveBeenCalledWith('GABC123');
      expect(onCopied).toHaveBeenCalledWith('GABC123');
      expect(btn.textContent).toBe('Copied!');
      expect(screen.getByRole('status').textContent).toBe('Copied to clipboard.');

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(btn.textContent).toBe('Copy');
      expect(screen.getByRole('status').textContent).toBe('');
    });

    it('clears pending reset timer cleanly on unmount without warnings', async () => {
      vi.useFakeTimers();
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });

      const { unmount } = render(<CopyButton value="GABC123" resetDelayMs={2000} />);
      await act(async () => {
        fireEvent.click(screen.getByRole('button'));
      });

      unmount();
      expect(clearTimeoutSpy).toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(2500);
      });
    });

    it('handles missing or rejecting clipboard gracefully', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('denied'));
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });

      render(<CopyButton value="GABC123" />);
      const btn = screen.getByRole('button');
      await act(async () => {
        fireEvent.click(btn);
      });

      expect(btn.textContent).toBe('Copy');
    });
  });

  describe('StatusBadge', () => {
    it('renders semantic variant attribute and content', () => {
      render(<StatusBadge variant="success">Active</StatusBadge>);
      const badge = screen.getByText('Active');
      expect(badge.getAttribute('data-variant')).toBe('success');
      expect(badge.className).toContain('loom-primitive-status-badge--success');
    });
  });

  describe('Skeleton', () => {
    it('renders accessible loading status and optional shimmer lines', () => {
      const { container } = render(<Skeleton label="Loading account..." lines={3} />);
      const status = screen.getByRole('status');
      expect(status.getAttribute('aria-busy')).toBe('true');
      expect(status.textContent).toContain('Loading account...');
      expect(container.querySelectorAll('.loom-primitive-skeleton-line')).toHaveLength(3);
    });
  });

  describe('EmptyState', () => {
    it('renders neutral empty state and alert error state with title/message', () => {
      const { rerender } = render(<EmptyState message="Nothing here." />);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText('Nothing here.')).toBeDefined();

      rerender(<EmptyState variant="error" title="Failed" message="Network unavailable" />);
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('Failed');
      expect(alert.textContent).toContain('Network unavailable');
    });
  });
});
