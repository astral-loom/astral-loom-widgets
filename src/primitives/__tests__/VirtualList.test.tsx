import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { VirtualList, getVirtualRange, type VirtualRange } from '../VirtualList';

describe('getVirtualRange', () => {
  const base = { itemCount: 500, itemHeight: 40, viewportHeight: 400, overscan: 5 };

  it('renders the first screen plus the overscan buffer at the top of the list', () => {
    // 400px / 40px = 10 visible rows, +1 for a partial row, +5 overscan below.
    expect(getVirtualRange({ ...base, scrollTop: 0 })).toEqual({
      start: 0,
      end: 16,
      offsetBefore: 0,
      offsetAfter: (500 - 16) * 40,
    });
  });

  it('keeps an overscan buffer on both sides in the middle of the list', () => {
    expect(getVirtualRange({ ...base, scrollTop: 100 * 40 + 15 })).toEqual({
      start: 95,
      end: 116,
      offsetBefore: 95 * 40,
      offsetAfter: (500 - 116) * 40,
    });
  });

  it('clamps to the end of the list when scrolled past the last row', () => {
    const range = getVirtualRange({ ...base, scrollTop: 999_999 });
    expect(range.end).toBe(500);
    expect(range.offsetAfter).toBe(0);
    expect(range.start).toBe(499 - 5);
    expect(range.offsetBefore).toBe(range.start * 40);
  });

  it('returns every item when the list is shorter than the viewport', () => {
    expect(getVirtualRange({ ...base, itemCount: 3, scrollTop: 0 })).toEqual({
      start: 0,
      end: 3,
      offsetBefore: 0,
      offsetAfter: 0,
    });
  });

  it('returns an empty range for empty lists and invalid row heights', () => {
    const empty = { start: 0, end: 0, offsetBefore: 0, offsetAfter: 0 };
    expect(getVirtualRange({ ...base, itemCount: 0, scrollTop: 0 })).toEqual(empty);
    expect(getVirtualRange({ ...base, itemHeight: 0, scrollTop: 0 })).toEqual(empty);
  });

  it('keeps the rendered height equal to the full list height', () => {
    for (const scrollTop of [0, 1234, 8000, 19_960]) {
      const { start, end, offsetBefore, offsetAfter } = getVirtualRange({ ...base, scrollTop });
      expect(offsetBefore + (end - start) * 40 + offsetAfter).toBe(500 * 40);
    }
  });
});

describe('VirtualList', () => {
  afterEach(() => {
    cleanup();
  });

  function renderList(children = vi.fn((range: VirtualRange) => <span>{range.start}</span>)) {
    render(
      <VirtualList itemCount={500} itemHeight={40} maxHeight={400} overscan={2} label="Items">
        {children}
      </VirtualList>,
    );
    return { children, viewport: screen.getByRole('region', { name: 'Items' }) };
  }

  it('renders a focusable, labelled scroll region capped at maxHeight', () => {
    const { viewport } = renderList();
    expect(viewport.tabIndex).toBe(0);
    expect(viewport.style.maxHeight).toBe('400px');
    expect(viewport.className).toContain('loom-virtual-list');
  });

  it('passes the visible window to its render function and follows scrolling', () => {
    const { children, viewport } = renderList();
    expect(children).toHaveBeenLastCalledWith({
      start: 0,
      end: 13,
      offsetBefore: 0,
      offsetAfter: (500 - 13) * 40,
    });

    viewport.scrollTop = 250 * 40;
    fireEvent.scroll(viewport);

    expect(children).toHaveBeenLastCalledWith({
      start: 248,
      end: 263,
      offsetBefore: 248 * 40,
      offsetAfter: (500 - 263) * 40,
    });
  });

  it('does not re-render while scrolling within the same row', () => {
    const { children, viewport } = renderList();
    viewport.scrollTop = 80;
    fireEvent.scroll(viewport);
    const callsAtRow2 = children.mock.calls.length;

    viewport.scrollTop = 95;
    fireEvent.scroll(viewport);
    viewport.scrollTop = 119;
    fireEvent.scroll(viewport);

    expect(children.mock.calls.length).toBe(callsAtRow2);
  });
});
