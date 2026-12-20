import React from 'react';
import './OfflineNotice.css';

export interface OfflineNoticeProps {
  /** Message shown while offline. */
  message?: React.ReactNode;
  /** Optional extra CSS class */
  className?: string;
}

/**
 * Small status indicator for lost connectivity. Pass `retryOnReconnect` to the
 * widget to refetch automatically when the connection returns.
 */
export function OfflineNotice({
  message = 'You are offline. Check your connection.',
  className = '',
}: OfflineNoticeProps): React.ReactElement {
  return (
    <p className={`loom-offline-notice ${className}`.trim()} role="status">
      <svg
        className="loom-icon loom-offline-notice__icon"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M2 2l12 12" />
        <path d="M3.5 6.5a7 7 0 0 1 3-1.6M12.5 6.5a7 7 0 0 0-1.4-1M5.5 9a4 4 0 0 1 1.6-1M10.5 9a4 4 0 0 0-.4-.4" />
        <path d="M8 12h.01" />
      </svg>
      <span>{message}</span>
    </p>
  );
}
