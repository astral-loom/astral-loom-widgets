/**
 * Typed manifest of every `--loom-*` design token defined in
 * `src/styles/theme.css`.
 *
 * `LOOM_THEME_TOKENS` in `../theme` remains the backwards-compatible list of
 * tokens that can be overridden through the theme helpers; this manifest is
 * the complete contract, including the semantic tokens added for warning and
 * info states, the focus ring, monospace typography, elevation shadows, the
 * spacing scale, and corner radii. A unit test keeps these names in sync with
 * the stylesheet so the two can never drift apart.
 */

/** Semantic status tokens paired with their background surfaces. */
export const LOOM_SEMANTIC_TOKENS = [
  '--loom-warning',
  '--loom-warning-bg',
  '--loom-info',
  '--loom-info-bg',
] as const;

/** Elevation, spacing, and shape tokens. */
export const LOOM_LAYOUT_TOKENS = [
  '--loom-font-mono',
  '--loom-shadow-sm',
  '--loom-shadow-md',
  '--loom-space-1',
  '--loom-space-2',
  '--loom-space-3',
  '--loom-space-4',
  '--loom-space-5',
  '--loom-space-6',
  '--loom-radius-sm',
  '--loom-radius-md',
  '--loom-radius-lg',
] as const;

/**
 * Every `--loom-*` token defined in `src/styles/theme.css`, in stylesheet
 * order: base surfaces and text, accent, status semantics, shape and
 * typography, then the focus ring.
 */
export const LOOM_THEME_TOKEN_MANIFEST = [
  '--loom-bg',
  '--loom-surface',
  '--loom-border',
  '--loom-text',
  '--loom-text-muted',
  '--loom-accent',
  '--loom-accent-hover',
  '--loom-success',
  '--loom-success-bg',
  '--loom-danger',
  '--loom-danger-bg',
  '--loom-warning',
  '--loom-warning-bg',
  '--loom-info',
  '--loom-info-bg',
  '--loom-radius',
  '--loom-radius-sm',
  '--loom-radius-md',
  '--loom-radius-lg',
  '--loom-font',
  '--loom-font-mono',
  '--loom-shadow-sm',
  '--loom-shadow-md',
  '--loom-space-1',
  '--loom-space-2',
  '--loom-space-3',
  '--loom-space-4',
  '--loom-space-5',
  '--loom-space-6',
  '--loom-focus-ring-width',
  '--loom-focus-ring-offset',
  '--loom-focus-ring-color',
  '--loom-pad-card',
  '--loom-pad-row',
  '--loom-font-size-base',
  '--loom-gap',
] as const;

export type LoomThemeTokenName = (typeof LOOM_THEME_TOKEN_MANIFEST)[number];

/** Built-in token values for the light theme, mirroring `src/styles/theme.css`. */
export const LOOM_LIGHT_THEME_TOKENS: Readonly<Record<LoomThemeTokenName, string>> = {
  '--loom-bg': '#ffffff',
  '--loom-surface': '#f8fafc',
  '--loom-border': '#e2e8f0',
  '--loom-text': '#1a202c',
  '--loom-text-muted': '#64748b',
  '--loom-accent': '#4f46e5',
  '--loom-accent-hover': '#4338ca',
  '--loom-success': '#15803d',
  '--loom-success-bg': '#dcfce7',
  '--loom-danger': '#b91c1c',
  '--loom-danger-bg': '#fee2e2',
  '--loom-warning': '#92400e',
  '--loom-warning-bg': '#fef3c7',
  '--loom-info': '#1e40af',
  '--loom-info-bg': '#dbeafe',
  '--loom-radius': '10px',
  '--loom-radius-sm': '6px',
  '--loom-radius-md': '8px',
  '--loom-radius-lg': '14px',
  '--loom-font': "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  '--loom-font-mono': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  '--loom-shadow-sm': '0 1px 2px rgb(15 23 42 / 0.06)',
  '--loom-shadow-md': '0 4px 12px rgb(15 23 42 / 0.12)',
  '--loom-space-1': '4px',
  '--loom-space-2': '8px',
  '--loom-space-3': '12px',
  '--loom-space-4': '16px',
  '--loom-space-5': '24px',
  '--loom-space-6': '32px',
  '--loom-focus-ring-width': '2px',
  '--loom-focus-ring-offset': '2px',
  '--loom-focus-ring-color': '#4f46e5',
  '--loom-pad-card': '1.25rem',
  '--loom-pad-row': '0.75rem',
  '--loom-font-size-base': '0.9375rem',
  '--loom-gap': '0.75rem',
};

/**
 * Built-in token values for the dark theme. Tokens the dark stylesheet block
 * does not redefine (radius, spacing, fonts) intentionally inherit the light
 * values, exactly as the CSS cascade resolves them.
 */
export const LOOM_DARK_THEME_TOKENS: Readonly<Record<LoomThemeTokenName, string>> = {
  ...LOOM_LIGHT_THEME_TOKENS,
  '--loom-bg': '#0f172a',
  '--loom-surface': '#1e293b',
  '--loom-border': '#334155',
  '--loom-text': '#f1f5f9',
  '--loom-text-muted': '#94a3b8',
  '--loom-accent': '#6366f1',
  '--loom-accent-hover': '#818cf8',
  '--loom-success': '#4ade80',
  '--loom-success-bg': '#14532d',
  '--loom-danger': '#f87171',
  '--loom-danger-bg': '#450a0a',
  '--loom-warning': '#fbbf24',
  '--loom-warning-bg': '#451a03',
  '--loom-info': '#93c5fd',
  '--loom-info-bg': '#172554',
  '--loom-shadow-sm': '0 1px 2px rgb(0 0 0 / 0.4)',
  '--loom-shadow-md': '0 4px 12px rgb(0 0 0 / 0.5)',
  '--loom-focus-ring-color': '#818cf8',
};

/**
 * Built-in token values for the WCAG AAA high-contrast theme. Every
 * foreground/background pair in this preset meets a contrast ratio of at
 * least 7:1; see the contrast verification tests.
 */
export const LOOM_HIGH_CONTRAST_THEME_TOKENS: Readonly<Record<LoomThemeTokenName, string>> = {
  ...LOOM_LIGHT_THEME_TOKENS,
  '--loom-bg': '#ffffff',
  '--loom-surface': '#ffffff',
  '--loom-border': '#000000',
  '--loom-text': '#000000',
  '--loom-text-muted': '#1f2937',
  '--loom-accent': '#1e40af',
  '--loom-accent-hover': '#1e3a8a',
  '--loom-success': '#14532d',
  '--loom-danger': '#7f1d1d',
  '--loom-warning': '#78350f',
  '--loom-info': '#1e3a8a',
  '--loom-shadow-sm': '0 1px 2px rgb(0 0 0 / 0.25)',
  '--loom-shadow-md': '0 4px 12px rgb(0 0 0 / 0.35)',
  '--loom-focus-ring-color': '#1e40af',
};

/** Built-in token values by theme name. */
export const LOOM_THEME_TOKEN_VALUES: Readonly<
  Record<'light' | 'dark' | 'high-contrast', Readonly<Record<LoomThemeTokenName, string>>>
> = {
  light: LOOM_LIGHT_THEME_TOKENS,
  dark: LOOM_DARK_THEME_TOKENS,
  'high-contrast': LOOM_HIGH_CONTRAST_THEME_TOKENS,
};

/** Returns true when `name` is a token in the manifest. */
export function isLoomThemeTokenName(name: string): name is LoomThemeTokenName {
  return (LOOM_THEME_TOKEN_MANIFEST as readonly string[]).includes(name);
}
