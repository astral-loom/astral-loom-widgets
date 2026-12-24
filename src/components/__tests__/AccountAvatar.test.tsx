import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StrKey } from '@stellar/stellar-sdk';
import { AccountAvatar } from '../AccountAvatar';

const ACCOUNT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 7));
const MUXED = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';

describe('AccountAvatar', () => {
  afterEach(cleanup);

  it('renders the address type, requested shape, size, and accessible label', () => {
    const { container } = render(
      <AccountAvatar address={CONTRACT} size={64} shape="rounded" className="custom-avatar" />,
    );
    const avatar = screen.getByRole('img', {
      name: `Stellar contract avatar for ${CONTRACT}`,
    });

    expect(avatar.getAttribute('width')).toBe('64');
    expect(avatar.getAttribute('height')).toBe('64');
    expect(avatar.getAttribute('data-shape')).toBe('rounded');
    expect(avatar.getAttribute('data-account-type')).toBe('contract');
    expect(avatar.classList.contains('custom-avatar')).toBe(true);
    expect(container.querySelector('.loom-account-avatar-badge text')?.textContent).toBe('C');
  });

  it('uses a distinct geometric mark for each address type without badges', () => {
    const account = render(<AccountAvatar address={ACCOUNT} showTypeBadge={false} />);
    const accountMark = account.container.querySelector(
      '.loom-account-avatar-pattern',
    )?.firstElementChild;
    cleanup();

    const contract = render(<AccountAvatar address={CONTRACT} showTypeBadge={false} />);
    const contractMark = contract.container.querySelector(
      '.loom-account-avatar-pattern',
    )?.firstElementChild;
    cleanup();

    const muxed = render(<AccountAvatar address={MUXED} showTypeBadge={false} />);
    const muxedPattern = muxed.container.querySelector('.loom-account-avatar-pattern');
    const muxedMark = muxedPattern?.firstElementChild;

    expect(accountMark?.tagName).toBe('rect');
    expect(contractMark?.tagName).toBe('path');
    expect(contractMark?.getAttribute('d')).not.toBe(muxedMark?.getAttribute('d'));
    expect(muxedPattern?.querySelector('.loom-account-avatar-muxed-mark')).toBeTruthy();
  });

  it('renders an accessible fallback for invalid addresses without a type badge', () => {
    const { container } = render(<AccountAvatar address="not-a-key" />);

    expect(screen.getByRole('img', { name: 'Invalid Stellar address' })).toBeTruthy();
    expect(container.querySelector('.loom-account-avatar-fallback')?.textContent).toBe('?');
    expect(container.querySelector('.loom-account-avatar-badge')).toBeNull();
  });

  it('produces identical SVG markup for server and client renders', () => {
    const serverMarkup = renderToStaticMarkup(<AccountAvatar address={MUXED} />);
    const secondServerMarkup = renderToStaticMarkup(<AccountAvatar address={MUXED} />);
    const { container } = render(<AccountAvatar address={MUXED} />);

    expect(secondServerMarkup).toBe(serverMarkup);
    expect(container.innerHTML).toBe(serverMarkup);
  });
});
