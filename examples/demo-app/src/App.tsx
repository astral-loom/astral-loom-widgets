import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import 'astral-loom-widgets/styles.css'
import {
  AccountSignerEditor,
  AssetBadge,
  BalanceCard,
  QRPaymentRequest,
  SorobanContractUI,
  TransactionHistory,
  loomThemeStyle,
} from 'astral-loom-widgets'
import type {
  AccountSigner,
  AccountThresholds,
  LoomThemeOverrides,
  NetworkName,
  SignerUpdatePlan,
} from 'astral-loom-widgets'
import { ThemeCustomizer } from './ThemeCustomizer'
import {
  DEMO_USDC_ISSUER,
  HIGH_CONTRAST_TOKENS,
  NETWORKS,
  PRESET_ACCOUNTS,
  PRESET_CONTRACTS,
  type ThemeMode,
} from './playground'
import './App.css'

const DEFAULT_ACCOUNT = PRESET_ACCOUNTS[0]!.publicKey
const DEFAULT_CONTRACT = PRESET_CONTRACTS[0]!.contractId

const SAMPLE_SIGNERS: AccountSigner[] = [
  { key: DEMO_USDC_ISSUER, weight: 1 },
]
const SAMPLE_THRESHOLDS: AccountThresholds = {
  masterWeight: 1,
  lowThreshold: 0,
  medThreshold: 1,
  highThreshold: 2,
}

function App() {
  const [publicKey, setPublicKey] = useState(DEFAULT_ACCOUNT)
  const [contractId, setContractId] = useState(DEFAULT_CONTRACT)
  const [network, setNetwork] = useState<NetworkName>('testnet')
  const [mode, setMode] = useState<ThemeMode>('dark')
  const [overrides, setOverrides] = useState<LoomThemeOverrides>({})
  const [signerPlan, setSignerPlan] = useState<SignerUpdatePlan | null>(null)

  // Inline custom properties on the wrapper beat theme.css, so every widget
  // below re-renders with the new tokens on the next paint.
  const themeStyle = useMemo(
    () =>
      loomThemeStyle({
        ...(mode === 'high-contrast' ? HIGH_CONTRAST_TOKENS : {}),
        ...overrides,
      }) as CSSProperties,
    [mode, overrides],
  )

  const loadPreset = (key: string) => {
    setPublicKey(key)
    setNetwork('testnet')
  }

  return (
    <div className="page" data-loom-theme={mode} style={themeStyle}>
      <header className="header">
        <div className="header-inner">
          <span className="logo">Astral Loom Widgets</span>
          <nav className="header-links" aria-label="Project links">
            <a href="https://github.com/astral-loom/astral-loom-widgets" target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href="https://www.npmjs.com/package/astral-loom-widgets" target="_blank" rel="noreferrer">
              npm
            </a>
          </nav>
        </div>
      </header>

      <main className="main">
        <section className="intro">
          <h1>Widget Playground</h1>
          <p>
            Every Stellar &amp; Soroban widget, live against the network you pick. Tweak the theme
            tokens and copy the CSS override when you like what you see.
          </p>
          <div className="badge-row">
            <AssetBadge assetCode="XLM" />
            <AssetBadge assetCode="USDC" issuer={DEMO_USDC_ISSUER} />
          </div>
        </section>

        <div className="playground">
          <aside className="controls" aria-label="Playground controls">
            <ThemeCustomizer
              mode={mode}
              onModeChange={setMode}
              overrides={overrides}
              onOverridesChange={setOverrides}
            />

            <section className="control-card" aria-labelledby="data-heading">
              <h2 id="data-heading">Data</h2>

              <label className="field" htmlFor="network-select">
                Network
                <select
                  id="network-select"
                  value={network}
                  onChange={(e) => setNetwork(e.target.value as NetworkName)}
                >
                  {NETWORKS.map((n) => (
                    <option key={n.value} value={n.value}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </label>

              <fieldset className="preset-group">
                <legend>Testnet accounts</legend>
                {PRESET_ACCOUNTS.map((preset) => (
                  <button
                    key={preset.publicKey}
                    type="button"
                    className="demo-button demo-button--ghost"
                    aria-pressed={publicKey === preset.publicKey && network === 'testnet'}
                    onClick={() => loadPreset(preset.publicKey)}
                  >
                    {preset.label}
                  </button>
                ))}
              </fieldset>

              <label className="field" htmlFor="public-key-input">
                Public key
                <input
                  id="public-key-input"
                  type="text"
                  spellCheck={false}
                  value={publicKey}
                  onChange={(e) => setPublicKey(e.target.value.trim())}
                />
              </label>

              <fieldset className="preset-group">
                <legend>Testnet contracts</legend>
                {PRESET_CONTRACTS.map((preset) => (
                  <button
                    key={preset.contractId}
                    type="button"
                    className="demo-button demo-button--ghost"
                    aria-pressed={contractId === preset.contractId && network === 'testnet'}
                    onClick={() => {
                      setContractId(preset.contractId)
                      setNetwork('testnet')
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </fieldset>

              <label className="field" htmlFor="contract-id-input">
                Contract ID
                <input
                  id="contract-id-input"
                  type="text"
                  spellCheck={false}
                  value={contractId}
                  onChange={(e) => setContractId(e.target.value.trim())}
                />
              </label>

              {network !== 'testnet' && (
                <p className="hint">The presets live on Testnet. On {network}, enter your own keys.</p>
              )}
            </section>
          </aside>

          <section className="widgets" aria-label="Widgets">
            <BalanceCard publicKey={publicKey} network={network} />
            <QRPaymentRequest destination={publicKey} amount="25" memo="Astral Loom Demo" />
            <SorobanContractUI contractId={contractId} network={network} />
            <div className="widget-wide">
              <TransactionHistory publicKey={publicKey} network={network} limit={5} />
            </div>
            <div className="widget-wide">
              <AccountSignerEditor
                currentSigners={SAMPLE_SIGNERS}
                currentThresholds={SAMPLE_THRESHOLDS}
                onSubmit={(plan) => setSignerPlan(plan)}
              />
              {signerPlan && (
                <pre className="snippet" aria-label="Signer update plan">
                  <code>{JSON.stringify(signerPlan, null, 2)}</code>
                </pre>
              )}
            </div>
          </section>
        </div>

        <p className="disclaimer">Testnet demo: no real funds involved. Nothing is signed or submitted.</p>
      </main>

      <footer className="footer">
        <p>
          Built with{' '}
          <a href="https://github.com/astral-loom" target="_blank" rel="noreferrer">
            Astral Loom
          </a>
        </p>
      </footer>
    </div>
  )
}

export default App
