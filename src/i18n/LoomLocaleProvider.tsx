import React, { createContext, useContext, useMemo } from 'react';
import { defaultMessages, LoomMessages } from './defaultMessages';
export type { LoomMessages } from './defaultMessages';

export interface LoomLocaleContextValue {
  locale: string;
  messages: LoomMessages;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
}

export interface LoomLocaleProviderProps {
  children: React.ReactNode;
  /** Locale passed to Intl formatters (defaults to the browser locale). */
  locale?: string;
  /** Override any subset of the built-in English messages. */
  messages?: Partial<LoomMessages>;
}

function browserLocale(): string {
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
  return 'en';
}

function createLocaleValue(
  locale: string,
  overrides?: Partial<LoomMessages>,
): LoomLocaleContextValue {
  const messages: LoomMessages = { ...defaultMessages, ...overrides };
  return {
    locale,
    messages,
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatDate: (value, options) =>
      new Intl.DateTimeFormat(locale, options).format(
        value instanceof Date ? value : new Date(value),
      ),
  };
}

const defaultLocaleValue = createLocaleValue(browserLocale());
const LoomLocaleContext = createContext<LoomLocaleContextValue>(defaultLocaleValue);

export function LoomLocaleProvider({
  children,
  locale,
  messages,
}: LoomLocaleProviderProps): React.ReactElement {
  const resolvedLocale = locale || browserLocale();
  const value = useMemo(
    () => createLocaleValue(resolvedLocale, messages),
    [resolvedLocale, messages],
  );
  return <LoomLocaleContext.Provider value={value}>{children}</LoomLocaleContext.Provider>;
}

/** Read widget messages and locale-aware Intl formatters from the nearest provider. */
export function useLoomLocale(): LoomLocaleContextValue {
  return useContext(LoomLocaleContext);
}
