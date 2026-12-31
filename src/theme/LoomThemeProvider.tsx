import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LOOM_THEME_TOKEN_MANIFEST } from './tokens';
import type { LoomThemeTokenName } from './tokens';

/** Themes understood by the widget stylesheet (`src/styles/theme.css`). */
export type LoomThemeName = 'light' | 'dark' | 'system' | 'high-contrast';

/** Concrete theme applied to the wrapper once `system` is resolved. */
export type LoomResolvedTheme = 'light' | 'dark' | 'high-contrast';

export type LoomDensity = 'comfortable' | 'compact';

/**
 * Runtime token overrides, e.g. `{ '--loom-accent': '#ff0066' }`. Keys are
 * the `--loom-*` custom property names from the theme manifest; unknown keys
 * and unsafe values are dropped before anything is applied.
 */
export type LoomThemeTokens = Partial<Record<LoomThemeTokenName, string>>;

export interface LoomThemeContextValue {
  /** Theme requested by the host app (`system` until resolved). */
  theme: LoomThemeName;
  /** Concrete theme applied via `data-loom-theme` on the wrapper. */
  resolvedTheme: LoomResolvedTheme;
  density: LoomDensity;
  /** Sanitized token overrides currently applied to the wrapper. */
  tokens: Partial<Record<LoomThemeTokenName, string>>;
}

export interface LoomThemeProviderProps {
  children: React.ReactNode;
  /** `light`, `dark`, `system` (follows the OS), or `high-contrast`. */
  theme?: LoomThemeName;
  /** Runtime `--loom-*` overrides scoped to the provider wrapper. */
  tokens?: LoomThemeTokens;
  /** Density hint exposed as `data-loom-density` for host stylesheets. */
  density?: LoomDensity;
  className?: string;
}

const LoomThemeContext = createContext<LoomThemeContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  density: 'comfortable',
  tokens: {},
});

function prefersDarkColorScheme(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

function resolveTheme(theme: LoomThemeName, systemPrefersDark: boolean): LoomResolvedTheme {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light';
  return theme;
}

/**
 * Applies the requested theme to a wrapper element: `data-loom-theme` and
 * `data-loom-density` attributes plus inline `--loom-*` overrides set through
 * `style.setProperty` (no inline `style` attribute, so strict CSP hosts keep
 * working). In `system` mode it follows `prefers-color-scheme` live and
 * removes its listener on unmount. SSR-safe: without `window.matchMedia` the
 * system theme falls back to `light`.
 */
export function LoomThemeProvider({
  children,
  theme = 'light',
  tokens,
  density = 'comfortable',
  className,
}: LoomThemeProviderProps): React.ReactElement {
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    theme === 'system' ? prefersDarkColorScheme() : false,
  );
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const appliedTokens = useMemo<Partial<Record<LoomThemeTokenName, string>>>(() => {
    return sanitizeRuntimeTokens(tokens);
  }, [tokens]);

  useEffect(() => {
    if (theme !== 'system') return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [theme]);

  const resolvedTheme = resolveTheme(theme, systemPrefersDark);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const applied: string[] = [];
    for (const [name, value] of Object.entries(appliedTokens)) {
      wrapper.style.setProperty(name, value);
      applied.push(name);
    }
    return () => {
      for (const name of applied) wrapper.style.removeProperty(name);
    };
  }, [appliedTokens]);

  const value = useMemo<LoomThemeContextValue>(
    () => ({ theme, resolvedTheme, density, tokens: appliedTokens }),
    [theme, resolvedTheme, density, appliedTokens],
  );

  return (
    <LoomThemeContext.Provider value={value}>
      <div
        ref={wrapperRef}
        data-loom-theme={resolvedTheme}
        data-loom-density={density}
        className={className}
      >
        {children}
      </div>
    </LoomThemeContext.Provider>
  );
}

/** Read the active theme, density, and applied token overrides. */
export function useLoomTheme(): LoomThemeContextValue {
  return useContext(LoomThemeContext);
}

/**
 * Tokens accepted as runtime overrides: the complete manifest from
 * `src/theme/tokens.ts`, kept here so hosts can validate overrides before
 * passing them to the provider.
 */
export const LOOM_RUNTIME_THEME_TOKENS: readonly LoomThemeTokenName[] = LOOM_THEME_TOKEN_MANIFEST;

/** Characters that could end a declaration or open a new rule/comment. */
const UNSAFE_TOKEN_VALUE = /[;{}<>\\]|\/\*|\*\//;

function sanitizeRuntimeTokens(
  tokens: LoomThemeTokens | undefined,
): Partial<Record<LoomThemeTokenName, string>> {
  const clean: Partial<Record<LoomThemeTokenName, string>> = {};
  if (!tokens) return clean;
  for (const token of LOOM_THEME_TOKEN_MANIFEST) {
    const raw = tokens[token];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value || UNSAFE_TOKEN_VALUE.test(value)) continue;
    clean[token] = value;
  }
  return clean;
}
