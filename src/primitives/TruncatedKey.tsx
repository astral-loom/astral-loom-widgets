import React from 'react';
import './primitives.css';

export function truncateKey(
  value: string,
  startChars = 4,
  endChars = 4,
  maxLength?: number,
): string {
  const threshold = maxLength ?? startChars + endChars + 4;
  if (value.length <= threshold) {
    return value;
  }
  const start = Math.max(0, startChars);
  const end = Math.max(0, endChars);
  if (end === 0) {
    return `${value.slice(0, start)}...`;
  }
  return `${value.slice(0, start)}...${value.slice(-end)}`;
}

export interface TruncatedKeyProps {
  /** Full Stellar key, contract ID, or identifier */
  value: string;
  /** Number of leading characters to keep (default: 4) */
  startChars?: number;
  /** Number of trailing characters to keep (default: 4) */
  endChars?: number;
  /** Maximum length before truncation applies (default: startChars + endChars + 4) */
  maxLength?: number;
  /** Element tag to render (default: 'span') */
  as?: 'span' | 'div' | 'code';
  /** Optional tooltip title (defaults to full value) */
  title?: string;
  /** Optional extra CSS class */
  className?: string;
}

export function TruncatedKey({
  value,
  startChars = 4,
  endChars = 4,
  maxLength,
  as = 'span',
  title,
  className = '',
}: TruncatedKeyProps): React.ReactElement {
  const Tag = as;
  const resolvedClass = className ? className.trim() : 'loom-primitive-truncated-key';
  return (
    <Tag className={resolvedClass} title={title ?? value}>
      {truncateKey(value, startChars, endChars, maxLength)}
    </Tag>
  );
}
