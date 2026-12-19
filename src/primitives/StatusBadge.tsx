import React from 'react';
import './primitives.css';

export type StatusBadgeVariant = 'neutral' | 'accent' | 'success' | 'danger';

export interface StatusBadgeProps {
  /** Visual semantic tone */
  variant?: StatusBadgeVariant;
  /** Optional extra CSS class */
  className?: string;
  /** Optional tooltip title */
  title?: string;
  /** Badge contents */
  children: React.ReactNode;
}

export function StatusBadge({
  variant = 'neutral',
  className = '',
  title,
  children,
}: StatusBadgeProps): React.ReactElement {
  const resolvedClass = className
    ? className.trim()
    : `loom-primitive-status-badge loom-primitive-status-badge--${variant}`;

  return (
    <span className={resolvedClass} title={title} data-variant={variant}>
      {children}
    </span>
  );
}
