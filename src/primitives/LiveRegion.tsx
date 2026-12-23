import React from 'react';
import './primitives.css';

export function VisuallyHidden({
  children,
  ...props
}: React.ComponentPropsWithoutRef<'span'>): React.ReactElement {
  return (
    <span {...props} className={`loom-sr-only ${props.className ?? ''}`.trim()}>
      {children}
    </span>
  );
}

/** Keep mounted before a user action so assistive technology can observe changes. */
export function LiveRegion({ message = '' }: { message?: string }): React.ReactElement {
  return (
    <VisuallyHidden role="status" aria-live="polite" aria-atomic="true">
      {message}
    </VisuallyHidden>
  );
}
