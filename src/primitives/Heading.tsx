import React from 'react';
import './primitives.css';

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface HeadingProps {
  level?: HeadingLevel;
  className?: string;
  children: React.ReactNode;
}

const headingTags: Record<HeadingLevel, 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'> = {
  1: 'h1',
  2: 'h2',
  3: 'h3',
  4: 'h4',
  5: 'h5',
  6: 'h6',
};

export function Heading({ level = 3, className = '', children }: HeadingProps): React.ReactElement {
  const Tag = headingTags[level];

  return <Tag className={`loom-heading ${className}`.trim()}>{children}</Tag>;
}
