/**
 * Helpers for building `--loom-*` theme overrides, used by the demo
 * playground's Theme Customizer and available to consumers.
 */

/** Theme tokens that can be overridden with {@link buildLoomThemeCss}. */
export const LOOM_THEME_TOKENS = [
  '--loom-bg',
  '--loom-surface',
  '--loom-border',
  '--loom-text',
  '--loom-text-muted',
  '--loom-accent',
  '--loom-accent-hover',
  '--loom-focus-ring-width',
  '--loom-focus-ring-offset',
  '--loom-focus-ring-color',
  '--loom-success',
  '--loom-success-bg',
  '--loom-danger',
  '--loom-danger-bg',
  '--loom-radius',
  '--loom-font',
  '--loom-pad-card',
  '--loom-pad-row',
  '--loom-font-size-base',
  '--loom-gap',
] as const;

export type LoomThemeToken = (typeof LOOM_THEME_TOKENS)[number];

/** A partial set of token values, e.g. `{ '--loom-accent': '#ff0066' }`. */
export type LoomThemeOverrides = Partial<Record<LoomThemeToken, string>>;

/** Built-in token values, mirroring `src/styles/theme.css`. */
export const LOOM_THEME_DEFAULTS: Readonly<
  Record<'light' | 'dark', Readonly<Record<LoomThemeToken, string>>>
> = {
  light: {
    '--loom-bg': '#ffffff',
    '--loom-surface': '#f8fafc',
    '--loom-border': '#e2e8f0',
    '--loom-text': '#1a202c',
    '--loom-text-muted': '#64748b',
    '--loom-accent': '#4f46e5',
    '--loom-accent-hover': '#4338ca',
    '--loom-focus-ring-width': '2px',
    '--loom-focus-ring-offset': '2px',
    '--loom-focus-ring-color': '#4f46e5',
    '--loom-success': '#15803d',
    '--loom-success-bg': '#dcfce7',
    '--loom-danger': '#b91c1c',
    '--loom-danger-bg': '#fee2e2',
    '--loom-radius': '10px',
    '--loom-font': "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    '--loom-pad-card': '1.25rem',
    '--loom-pad-row': '0.75rem',
    '--loom-font-size-base': '0.9375rem',
    '--loom-gap': '0.75rem',
  },
  dark: {
    '--loom-bg': '#0f172a',
    '--loom-surface': '#1e293b',
    '--loom-border': '#334155',
    '--loom-text': '#f1f5f9',
    '--loom-text-muted': '#94a3b8',
    '--loom-accent': '#6366f1',
    '--loom-accent-hover': '#818cf8',
    '--loom-focus-ring-width': '2px',
    '--loom-focus-ring-offset': '2px',
    '--loom-focus-ring-color': '#818cf8',
    '--loom-success': '#4ade80',
    '--loom-success-bg': '#14532d',
    '--loom-danger': '#f87171',
    '--loom-danger-bg': '#450a0a',
    '--loom-radius': '10px',
    '--loom-font': "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    '--loom-pad-card': '1.25rem',
    '--loom-pad-row': '0.75rem',
    '--loom-font-size-base': '0.9375rem',
    '--loom-gap': '0.75rem',
  },
};

const TOKEN_SET: ReadonlySet<string> = new Set(LOOM_THEME_TOKENS);

/** Characters that could end a declaration or open a new rule/comment. */
const UNSAFE_VALUE = /[;{}<>\\]|\/\*|\*\//;

export function isLoomThemeToken(name: string): name is LoomThemeToken {
  return TOKEN_SET.has(name);
}

/**
 * Returns the overrides that are safe to emit: known `--loom-*` tokens with
 * non-empty values that cannot break out of a CSS declaration. Order follows
 * {@link LOOM_THEME_TOKENS}.
 */
export function sanitizeLoomThemeOverrides(
  overrides: Readonly<Record<string, string | undefined>>,
): Array<[LoomThemeToken, string]> {
  const entries: Array<[LoomThemeToken, string]> = [];
  for (const token of LOOM_THEME_TOKENS) {
    const raw = overrides[token];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value || UNSAFE_VALUE.test(value)) continue;
    entries.push([token, value]);
  }
  return entries;
}

/**
 * Builds a CSS rule overriding theme tokens, e.g.
 * `:root {\n  --loom-accent: #ff0066;\n}`. Unknown tokens and unsafe values are
 * dropped. Returns an empty string when nothing remains.
 */
export function buildLoomThemeCss(
  overrides: Readonly<Record<string, string | undefined>>,
  selector = ':root',
): string {
  const entries = sanitizeLoomThemeOverrides(overrides);
  if (entries.length === 0) return '';
  const body = entries.map(([token, value]) => `  ${token}: ${value};`).join('\n');
  return `${selector} {\n${body}\n}\n`;
}

/**
 * Converts overrides into an inline `style` object, so a wrapper element can
 * retheme every widget inside it instantly.
 */
export function loomThemeStyle(
  overrides: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(sanitizeLoomThemeOverrides(overrides));
}
