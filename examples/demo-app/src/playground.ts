import { LOOM_THEME_DEFAULTS } from 'astral-loom-widgets'
import type { LoomThemeOverrides, LoomThemeToken, NetworkName } from 'astral-loom-widgets'

export type ThemeMode = 'light' | 'dark' | 'high-contrast'

export const THEME_MODES: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'high-contrast', label: 'High contrast' },
]

/** High-contrast token set applied on top of the light defaults. */
export const HIGH_CONTRAST_TOKENS: LoomThemeOverrides = {
  '--loom-bg': '#000000',
  '--loom-surface': '#000000',
  '--loom-border': '#ffffff',
  '--loom-text': '#ffffff',
  '--loom-text-muted': '#ffff00',
  '--loom-accent': '#ffff00',
  '--loom-accent-hover': '#ffffff',
  '--loom-success': '#00ff00',
  '--loom-success-bg': '#000000',
  '--loom-danger': '#ff6b6b',
  '--loom-danger-bg': '#000000',
}

/** Tokens the Theme Customizer edits live. */
export const EDITABLE_TOKENS: ReadonlyArray<{
  token: LoomThemeToken
  label: string
  kind: 'color' | 'radius'
}> = [
  { token: '--loom-accent', label: 'Accent', kind: 'color' },
  { token: '--loom-bg', label: 'Background', kind: 'color' },
  { token: '--loom-surface', label: 'Surface', kind: 'color' },
  { token: '--loom-radius', label: 'Corner radius', kind: 'radius' },
]

export const MAX_RADIUS_PX = 24

/** Token values in effect for a mode before the visitor edits anything. */
export function modeDefaults(mode: ThemeMode): Record<LoomThemeToken, string> {
  if (mode === 'high-contrast') {
    return { ...LOOM_THEME_DEFAULTS.light, ...HIGH_CONTRAST_TOKENS } as Record<LoomThemeToken, string>
  }
  return { ...LOOM_THEME_DEFAULTS[mode] }
}

export const NETWORKS: ReadonlyArray<{ value: NetworkName; label: string }> = [
  { value: 'testnet', label: 'Testnet' },
  { value: 'futurenet', label: 'Futurenet' },
  { value: 'mainnet', label: 'Mainnet' },
]

/**
 * Public Testnet accounts and contracts, checked on Testnet Horizon and
 * Soroban RPC. Testnet is reset periodically, so these may need refreshing.
 */
export const PRESET_ACCOUNTS: ReadonlyArray<{ label: string; publicKey: string }> = [
  {
    label: 'Demo account',
    publicKey: 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST',
  },
  {
    label: 'Testnet USDC issuer (Circle)',
    publicKey: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  },
]

export const PRESET_CONTRACTS: ReadonlyArray<{ label: string; contractId: string }> = [
  {
    label: 'Native XLM (SAC)',
    contractId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  },
  {
    label: 'Testnet USDC (SAC)',
    contractId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  },
]

export const DEMO_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
