import React from 'react';

interface IconProps {
  className?: string;
}

const baseSvgProps: React.SVGProps<SVGSVGElement> = {
  width: 14,
  height: 14,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  focusable: 'false',
};

/** Incoming / Receive arrow (down-left) */
export function ReceiveIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <path d="M11.5 4.5 4.5 11.5" />
      <path d="M10.5 11.5h-6v-6" />
    </svg>
  );
}

/** Outgoing / Send arrow (up-right) */
export function SendIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <path d="M4.5 11.5 11.5 4.5" />
      <path d="M5.5 4.5h6v6" />
    </svg>
  );
}

/** Account Created (plus inside circle) */
export function AccountCreatedIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v6" />
      <path d="M5 8h6" />
    </svg>
  );
}

/** Account Funded (minus inside circle) */
export function AccountFundedIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <circle cx="8" cy="8" r="6" />
      <path d="M5 8h6" />
    </svg>
  );
}

/** Neutral operation icon (dot inside circle) */
export function NeutralOpIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Error / Alert icon (triangle with exclamation mark) */
export function ErrorIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <path d="M8 2.25 14 13H2L8 2.25Z" />
      <path d="M8 6.25v3" />
      <circle cx="8" cy="11.25" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Success icon (checkmark inside circle) */
export function SuccessIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8 1.75 1.75L10.75 6.25" />
    </svg>
  );
}

/** Network pill icon (globe) */
export function NetworkIcon({ className = '' }: IconProps): React.ReactElement {
  return (
    <svg {...baseSvgProps} className={`loom-icon ${className}`.trim()}>
      <circle cx="8" cy="8" r="6" />
      <path d="M2.25 8h11.5" />
      <path d="M8 2a9.5 9.5 0 0 1 0 12" />
      <path d="M8 2a9.5 9.5 0 0 0 0 12" />
    </svg>
  );
}
