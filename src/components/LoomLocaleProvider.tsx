import React from 'react';
export { LoomLocaleProvider, useLoomLocale } from '../i18n/LoomLocaleProvider';
export type { LoomLocaleContextValue } from '../i18n/LoomLocaleProvider';

export interface LoomLocaleProviderProps {
  children: React.ReactNode;
  /** Locale passed to Intl formatters (defaults to the browser locale). */
  locale?: string;
  /** Override any subset of the built-in English messages. */
  messages?: Partial<Record<string, string>>;
}
