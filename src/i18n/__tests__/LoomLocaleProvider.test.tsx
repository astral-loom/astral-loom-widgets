import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoomLocaleProvider, useLoomLocale } from '../LoomLocaleProvider';

function LocaleProbe(): React.ReactElement {
  const { locale, messages, formatNumber, formatDate } = useLoomLocale();
  return (
    <div>
      <span>{locale}</span>
      <span>{messages.accountBalance}</span>
      <span>{formatNumber(1234.5)}</span>
      <span>
        {formatDate('2024-01-02T00:00:00Z', {
          timeZone: 'UTC',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })}
      </span>
    </div>
  );
}

describe('LoomLocaleProvider', () => {
  it('merges partial messages and formats values with the configured locale', () => {
    render(
      <LoomLocaleProvider locale="de-DE" messages={{ accountBalance: 'Kontostand' }}>
        <LocaleProbe />
      </LoomLocaleProvider>,
    );

    expect(screen.getByText('de-DE')).toBeTruthy();
    expect(screen.getByText('Kontostand')).toBeTruthy();
    expect(screen.getByText('1.234,5')).toBeTruthy();
    expect(screen.getByText('02.01.2024')).toBeTruthy();
  });

  it('works without a provider using the built-in English defaults', () => {
    render(<LocaleProbe />);
    expect(screen.getByText('Account Balance')).toBeTruthy();
    expect(screen.getByText('1,234.5')).toBeTruthy();
  });
});
