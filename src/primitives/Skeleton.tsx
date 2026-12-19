import React from 'react';
import './primitives.css';

export interface SkeletonProps {
  /** Accessible status text displayed while loading */
  label?: string;
  /** Number of decorative shimmer placeholder bars (default: 0) */
  lines?: number;
  /** HTML wrapper tag (default: 'div') */
  as?: 'div' | 'p';
  /** Optional extra CSS class */
  className?: string;
}

export function Skeleton({
  label = 'Loading...',
  lines = 0,
  as = 'div',
  className = '',
}: SkeletonProps): React.ReactElement {
  const Tag = as;
  const resolvedClass = className ? className.trim() : 'loom-primitive-skeleton';

  return (
    <Tag className={resolvedClass} role="status" aria-busy="true">
      {label}
      {lines > 0 && (
        <span className="loom-primitive-skeleton-lines" aria-hidden="true">
          {Array.from({ length: lines }, (_, idx) => (
            <span key={idx} className="loom-primitive-skeleton-line" />
          ))}
        </span>
      )}
    </Tag>
  );
}
