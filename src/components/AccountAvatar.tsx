import React from 'react';
import { generateIdenticon } from '../utils/identicon';
import './AccountAvatar.css';

export interface AccountAvatarProps {
  /** Stellar account (`G...`), Soroban contract (`C...`), or muxed (`M...`) address */
  address: string;
  /** Rendered width and height in pixels */
  size?: number;
  /** Outer avatar silhouette */
  shape?: 'circle' | 'rounded' | 'square';
  /** Show the address kind in a small corner badge */
  showTypeBadge?: boolean;
  /** Optional extra CSS class */
  className?: string;
}

const TYPE_LABELS = {
  account: 'G',
  contract: 'C',
  muxed: 'M',
} as const;

const TYPE_NAMES = {
  account: 'account',
  contract: 'contract',
  muxed: 'muxed account',
} as const;

export function AccountAvatar({
  address,
  size = 40,
  shape = 'circle',
  showTypeBadge = true,
  className = '',
}: AccountAvatarProps): React.ReactElement {
  const identicon = generateIdenticon(address);
  const { kind } = identicon;
  const valid = kind !== 'invalid';
  const background =
    shape === 'circle' ? (
      <circle className="loom-account-avatar-background" cx="20" cy="20" r="19" />
    ) : (
      <rect
        className="loom-account-avatar-background"
        x="1"
        y="1"
        width="38"
        height="38"
        rx={shape === 'rounded' ? 8 : 0}
      />
    );

  return (
    <svg
      className={`loom-account-avatar ${className}`.trim()}
      viewBox="0 0 40 40"
      width={size}
      height={size}
      data-shape={shape}
      data-account-type={identicon.kind}
      role="img"
      aria-label={
        valid
          ? `Stellar ${TYPE_NAMES[kind]} avatar for ${address.trim()}`
          : 'Invalid Stellar address'
      }
      xmlns="http://www.w3.org/2000/svg"
    >
      {background}
      {valid ? (
        <g
          className={`loom-account-avatar-pattern loom-account-avatar-pattern-${kind}`}
          fill={`hsl(${identicon.hue} 66% 42%)`}
        >
          {identicon.cells.map(({ x, y }, index) => {
            if (kind === 'contract') {
              return (
                <path
                  key={`${x}-${y}-${index}`}
                  d={`M${x + 2} ${y}l2 1.15v1.7L${x + 2} ${y + 4}l-2-1.15v-1.7z`}
                />
              );
            }
            if (kind === 'muxed') {
              return <path key={`${x}-${y}-${index}`} d={`M${x + 2} ${y}l2 2-2 2-2-2z`} />;
            }
            return <rect key={`${x}-${y}-${index}`} x={x} y={y} width="4" height="4" rx="1" />;
          })}
          {kind === 'muxed' && (
            <path
              className="loom-account-avatar-muxed-mark"
              d="M17 11v18m-6-9h18"
              strokeLinecap="round"
            />
          )}
        </g>
      ) : (
        <text className="loom-account-avatar-fallback" x="20" y="27" textAnchor="middle">
          ?
        </text>
      )}
      {showTypeBadge && valid && (
        <g className="loom-account-avatar-badge" aria-hidden="true">
          <circle cx="32" cy="32" r="7" />
          <text x="32" y="34.5" textAnchor="middle">
            {TYPE_LABELS[kind]}
          </text>
        </g>
      )}
    </svg>
  );
}
