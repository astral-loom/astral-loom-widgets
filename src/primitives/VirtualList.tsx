import React, { useCallback, useMemo, useRef, useState } from 'react';
import './VirtualList.css';

/** Rows rendered above and below the visible window so fast scrolling never shows a gap. */
export const DEFAULT_OVERSCAN = 5;

/** The slice of a list that should be in the DOM for the current scroll position. */
export interface VirtualRange {
  /** Index of the first item to render (inclusive). */
  start: number;
  /** Index after the last item to render (exclusive). */
  end: number;
  /** Height in px taken by the items above `start` that are not rendered. */
  offsetBefore: number;
  /** Height in px taken by the items from `end` onward that are not rendered. */
  offsetAfter: number;
}

export interface VirtualRangeOptions {
  itemCount: number;
  /** Fixed height of every item, in px. */
  itemHeight: number;
  /** Height of the scroll viewport, in px. */
  viewportHeight: number;
  /** Current `scrollTop` of the viewport, in px. */
  scrollTop: number;
  /** Extra items to render on each side of the visible window. */
  overscan?: number;
}

/**
 * Works out which items of a fixed-row-height list are visible, plus an
 * overscan buffer on each side. Pure, so it can be unit tested on its own.
 */
export function getVirtualRange({
  itemCount,
  itemHeight,
  viewportHeight,
  scrollTop,
  overscan = DEFAULT_OVERSCAN,
}: VirtualRangeOptions): VirtualRange {
  if (itemCount <= 0 || itemHeight <= 0) {
    return { start: 0, end: 0, offsetBefore: 0, offsetAfter: 0 };
  }

  const buffer = Math.max(0, Math.floor(overscan));
  const firstVisible = Math.min(itemCount - 1, Math.max(0, Math.floor(scrollTop / itemHeight)));
  // One extra row covers a partially visible row at the bottom edge.
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / itemHeight)) + 1;

  const start = Math.max(0, firstVisible - buffer);
  const end = Math.min(itemCount, firstVisible + visibleCount + buffer);

  return {
    start,
    end,
    offsetBefore: start * itemHeight,
    offsetAfter: (itemCount - end) * itemHeight,
  };
}

export interface VirtualListProps {
  /** Total number of items in the list. */
  itemCount: number;
  /** Fixed height of every item, in px. Items must render at exactly this height. */
  itemHeight: number;
  /** Maximum height of the scroll viewport, in px. */
  maxHeight: number;
  /** Extra items to render on each side of the visible window (default 5). */
  overscan?: number;
  /** Accessible name of the scrollable region, announced to screen readers. */
  label: string;
  /** Extra CSS class for the scroll viewport. */
  className?: string;
  /**
   * Renders the visible slice. Callers own the list markup (`<ul>`, `<table>`,
   * ...) and must reserve `offsetBefore` / `offsetAfter` px around the rendered
   * items, for example with padding or spacer rows, so the scrollbar keeps the
   * height of the full list.
   */
  children: (range: VirtualRange) => React.ReactNode;
}

/**
 * Zero-dependency windowing helper for long fixed-height lists. It renders a
 * focusable, labelled scroll region (so keyboard users can scroll it with the
 * arrow, Page Up/Down, Home and End keys) and only asks for the items that are
 * visible plus an overscan buffer.
 */
export function VirtualList({
  itemCount,
  itemHeight,
  maxHeight,
  overscan = DEFAULT_OVERSCAN,
  label,
  className = '',
  children,
}: VirtualListProps): React.ReactElement {
  // Track the first visible row rather than raw scrollTop, and only update
  // state when it changes, so scrolling within a row does not re-render.
  const [firstVisibleRow, setFirstVisibleRow] = useState(0);
  const firstVisibleRowRef = useRef(0);

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      if (itemHeight <= 0) return;
      const row = Math.max(0, Math.floor(event.currentTarget.scrollTop / itemHeight));
      if (row === firstVisibleRowRef.current) return;
      firstVisibleRowRef.current = row;
      setFirstVisibleRow(row);
    },
    [itemHeight],
  );

  const range = useMemo(
    () =>
      getVirtualRange({
        itemCount,
        itemHeight,
        viewportHeight: maxHeight,
        scrollTop: firstVisibleRow * itemHeight,
        overscan,
      }),
    [itemCount, itemHeight, maxHeight, firstVisibleRow, overscan],
  );

  return (
    <div
      className={`loom-virtual-list ${className}`.trim()}
      ref={(node) => {
        if (node) node.style.maxHeight = `${maxHeight}px`;
      }}
      onScroll={handleScroll}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {children(range)}
    </div>
  );
}
