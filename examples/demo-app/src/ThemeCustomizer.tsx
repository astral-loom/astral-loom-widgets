import { useId, useState } from 'react'
import { buildLoomThemeCss } from 'astral-loom-widgets'
import type { LoomThemeOverrides, LoomThemeToken } from 'astral-loom-widgets'
import {
  EDITABLE_TOKENS,
  MAX_RADIUS_PX,
  THEME_MODES,
  modeDefaults,
  type ThemeMode,
} from './playground'

export interface ThemeCustomizerProps {
  mode: ThemeMode
  onModeChange: (mode: ThemeMode) => void
  overrides: LoomThemeOverrides
  onOverridesChange: (overrides: LoomThemeOverrides) => void
}

type CopyState = 'idle' | 'copied' | 'failed'

export function ThemeCustomizer({
  mode,
  onModeChange,
  overrides,
  onOverridesChange,
}: ThemeCustomizerProps) {
  const [open, setOpen] = useState(true)
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const panelId = useId()
  const defaults = modeDefaults(mode)

  const valueOf = (token: LoomThemeToken) => overrides[token] ?? defaults[token]

  const setToken = (token: LoomThemeToken, value: string) => {
    onOverridesChange({ ...overrides, [token]: value })
    setCopyState('idle')
  }

  const snippet = buildLoomThemeCss(
    Object.fromEntries(EDITABLE_TOKENS.map(({ token }) => [token, valueOf(token)])),
  )

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <section className="customizer" aria-labelledby={`${panelId}-heading`}>
      <h2 id={`${panelId}-heading`} className="customizer-heading">
        <button
          type="button"
          className="customizer-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> Theme Customizer
        </button>
      </h2>

      <div id={panelId} className="customizer-body" hidden={!open}>
        <fieldset className="customizer-group">
          <legend>Theme</legend>
          <div className="segmented">
            {THEME_MODES.map((m) => (
              <label key={m.value} className="segmented-option">
                <input
                  type="radio"
                  name={`${panelId}-mode`}
                  value={m.value}
                  checked={mode === m.value}
                  onChange={() => {
                    onModeChange(m.value)
                    setCopyState('idle')
                  }}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="customizer-group">
          <legend>Tokens</legend>
          <div className="token-grid">
            {EDITABLE_TOKENS.map(({ token, label, kind }) => {
              const inputId = `${panelId}${token}`
              const value = valueOf(token)
              return (
                <div key={token} className="token-row">
                  <label htmlFor={inputId}>
                    {label} <code>{token}</code>
                  </label>
                  {kind === 'color' ? (
                    <input
                      id={inputId}
                      type="color"
                      value={value}
                      onChange={(e) => setToken(token, e.target.value)}
                    />
                  ) : (
                    <span className="token-range">
                      <input
                        id={inputId}
                        type="range"
                        min={0}
                        max={MAX_RADIUS_PX}
                        step={1}
                        value={Number.parseInt(value, 10) || 0}
                        aria-valuetext={value}
                        onChange={(e) => setToken(token, `${e.target.value}px`)}
                      />
                      <output htmlFor={inputId}>{value}</output>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="demo-button demo-button--ghost"
            onClick={() => {
              onOverridesChange({})
              setCopyState('idle')
            }}
          >
            Reset tokens
          </button>
        </fieldset>

        <div className="customizer-group">
          <div className="snippet-header">
            <span id={`${panelId}-snippet`}>CSS override</span>
            <button type="button" className="demo-button" onClick={() => void copySnippet()}>
              Copy CSS
            </button>
          </div>
          <pre className="snippet" aria-labelledby={`${panelId}-snippet`}>
            <code>{snippet}</code>
          </pre>
          <p className="snippet-status" role="status" aria-live="polite">
            {copyState === 'copied' && 'CSS copied to clipboard.'}
            {copyState === 'failed' && 'Copy failed. Select the snippet and copy it manually.'}
          </p>
        </div>
      </div>
    </section>
  )
}
