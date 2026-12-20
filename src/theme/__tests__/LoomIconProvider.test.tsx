import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { LoomIconSet } from '../LoomIconProvider';
import { defaultIcons, LoomIconProvider, useLoomIcons } from '../LoomIconProvider';

const iconNames: (keyof LoomIconSet)[] = [
  'copy',
  'check',
  'externalLink',
  'alert',
  'refresh',
  'chevron',
  'send',
  'receive',
];

function IconGallery(): React.JSX.Element {
  const icons = useLoomIcons();

  return (
    <div>
      {iconNames.map((name) => {
        const Icon = icons[name];
        return <Icon key={name} data-testid={`icon-${name}`} />;
      })}
    </div>
  );
}

describe('LoomIconProvider', () => {
  it('exposes all built-in icons by default as decorative inline SVGs', () => {
    render(<IconGallery />);

    for (const name of iconNames) {
      const icon = screen.getByTestId(`icon-${name}`);
      expect(icon.tagName.toLowerCase()).toBe('svg');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(defaultIcons[name]).toBeDefined();
    }
  });

  it('uses custom icons and falls back to defaults for unspecified icons', () => {
    const CustomCopyIcon: LoomIconSet['copy'] = (props) => (
      <svg aria-hidden="true" {...props} data-testid="custom-copy">
        <path d="M1 1h2" />
      </svg>
    );

    render(
      <LoomIconProvider icons={{ copy: CustomCopyIcon }}>
        <IconGallery />
      </LoomIconProvider>,
    );

    expect(screen.getByTestId('custom-copy')).toBeDefined();
    expect(screen.getByTestId('icon-check').getAttribute('viewBox')).toBe('0 0 24 24');
    expect(screen.getAllByTestId(/^(icon-|custom-copy)/)).toHaveLength(iconNames.length);
  });
});
