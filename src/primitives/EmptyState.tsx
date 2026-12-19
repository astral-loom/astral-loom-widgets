import React from 'react';
import './primitives.css';

export interface EmptyStateProps {
  /** Visual variant: 'empty' for neutral messages, 'error' for alert states */
  variant?: 'empty' | 'error';
  /** Optional heading text */
  title?: React.ReactNode;
  /** Optional message body */
  message?: React.ReactNode;
  /** Optional custom children rendered inside the container */
  children?: React.ReactNode;
  /** HTML wrapper tag (default: 'div') */
  as?: 'div' | 'p';
  /** Optional ARIA role (defaults to 'alert' when variant === 'error') */
  role?: React.AriaRole;
  /** Optional extra CSS class */
  className?: string;
  /** Optional CSS class for title element */
  titleClassName?: string;
  /** Optional CSS class for message element */
  messageClassName?: string;
}

export function EmptyState({
  variant = 'empty',
  title,
  message,
  children,
  as = 'div',
  role,
  className = '',
  titleClassName,
  messageClassName,
}: EmptyStateProps): React.ReactElement {
  const Tag = as;
  const resolvedRole = role ?? (variant === 'error' ? 'alert' : undefined);
  const resolvedClass = className
    ? className.trim()
    : `loom-primitive-empty-state loom-primitive-empty-state--${variant}`;

  return (
    <Tag className={resolvedClass} role={resolvedRole}>
      {title && <div className={titleClassName}>{title}</div>}
      {message && <p className={messageClassName}>{message}</p>}
      {children}
    </Tag>
  );
}
