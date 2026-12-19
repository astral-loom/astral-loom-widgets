import { useState, type KeyboardEvent } from 'react'
import { AssetBadge, BalanceCard, QRPaymentRequest, TransactionHistory } from 'astral-loom-widgets'

const REPO = 'https://github.com/astral-loom'
const NPM_KIT = 'https://www.npmjs.com/package/astral-loom-kit'
const NPM_WIDGETS = 'https://www.npmjs.com/package/astral-loom-widgets'
const DEMO = 'https://astral-loom-widgets.vercel.app'
const DEMO_PUBLIC_KEY = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST'
const REFERENCE_PUBLIC_KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
const DEMO_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'

const quickStarts = {
  kit: {
    label: 'astral-loom-kit',
    filename: 'wallet.ts',
    code: `npm install astral-loom-kit @stellar/stellar-sdk @stellar/freighter-api

import { FreighterAdapter } from 'astral-loom-kit'

const wallet = new FreighterAdapter()
const publicKey = await wallet.connect()`,
  },
  cli: {
    label: 'astral-loom-cli',
    filename: 'terminal',
    code: `npm install --global astral-loom-cli

loom config set network testnet
loom balance ${DEMO_PUBLIC_KEY} --network testnet`,
  },
  widgets: {
    label: 'astral-loom-widgets',
    filename: 'AccountBalance.tsx',
    code: `npm install astral-loom-widgets @stellar/stellar-sdk react react-dom

import 'astral-loom-widgets/styles.css'
import { BalanceCard } from 'astral-loom-widgets'

<BalanceCard publicKey={publicKey} network="testnet" />`,
  },
} as const

type QuickStartTab = keyof typeof quickStarts

function Nav() {
  return (
    <nav className="nav">
      <div className="nav-inner">
        <a href="#" className="nav-logo">
          Astral Loom
        </a>
        <div className="nav-links">
          <a href="#quick-start">Kit</a>
          <a href="#quick-start">CLI</a>
          <a href="#showcase">Widgets</a>
          <a href="#quick-start">Quick Start</a>
          <a href={REPO} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href={NPM_KIT} target="_blank" rel="noreferrer" className="nav-cta">
            npm
          </a>
        </div>
      </div>
    </nav>
  )
}

function Hero() {
  return (
    <section className="hero">
      <div className="hero-content">
        <p className="hero-eyebrow">— Open Source Stellar Toolkit —</p>
        <h1>
          The missing toolkit
          <span>for Stellar developers.</span>
        </h1>
        <p className="hero-sub">
          An SDK, CLI, and React component library that removes the repeated boilerplate from
          Stellar dApp development — so you can ship faster.
        </p>
        <div className="hero-ctas">
          <a href={REPO} target="_blank" rel="noreferrer" className="btn btn-primary">
            View on GitHub
          </a>
          <a href={DEMO} target="_blank" rel="noreferrer" className="btn btn-secondary">
            Try the Live Demo
          </a>
        </div>
      </div>
    </section>
  )
}

function Toolkit() {
  return (
    <section id="toolkit" className="section">
      <div className="container">
        <div className="section-header">
          <p className="section-label">The Toolkit</p>
          <h2 className="section-title">Three packages, one ecosystem</h2>
          <p className="section-desc">
            Each package solves a different part of the Stellar dApp stack — use them together or
            pick just what you need.
          </p>
        </div>

        <div className="toolkit-grid">
          <div className="toolkit-card">
            <div className="toolkit-icon">🧵</div>
            <div className="toolkit-tag">Core SDK</div>
            <h3>astral-loom-kit</h3>
            <p>
              Unified wallet adapters for Freighter, Albedo, and xBull. Transaction builders, full
              Soroban RPC helpers, and typed human-readable error mapping.
            </p>
            <div className="toolkit-links">
              <a href={`${REPO}/astral-loom-kit`} target="_blank" rel="noreferrer">
                GitHub
              </a>
              <a href={NPM_KIT} target="_blank" rel="noreferrer">
                npm
              </a>
            </div>
          </div>

          <div className="toolkit-card">
            <div className="toolkit-icon">⚡</div>
            <div className="toolkit-tag">Command Line</div>
            <h3>astral-loom-cli</h3>
            <p>
              Create and fund testnet accounts, check balances, and decode XDR envelopes — all from
              your terminal without leaving the flow.
            </p>
            <div className="toolkit-links">
              <a href={`${REPO}/astral-loom-cli`} target="_blank" rel="noreferrer">
                GitHub
              </a>
            </div>
          </div>

          <div className="toolkit-card">
            <div className="toolkit-icon">🧩</div>
            <div className="toolkit-tag">UI Components</div>
            <h3>astral-loom-widgets</h3>
            <p>
              Drop-in React components for Stellar data — balance cards, transaction history,
              payment QR codes, and asset badges. Fetches live data from Horizon.
            </p>
            <div className="toolkit-links">
              <a href={`${REPO}/astral-loom-widgets`} target="_blank" rel="noreferrer">
                GitHub
              </a>
              <a href={NPM_WIDGETS} target="_blank" rel="noreferrer">
                npm
              </a>
              <a href={DEMO} target="_blank" rel="noreferrer">
                Demo
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function WidgetShowcase({
  darkTheme,
  onThemeToggle,
}: {
  darkTheme: boolean
  onThemeToggle: () => void
}) {
  const [publicKey, setPublicKey] = useState(DEMO_PUBLIC_KEY)

  return (
    <section id="showcase" className="section">
      <div className="container">
        <div className="section-header">
          <p className="section-label">Live Testnet Preview</p>
          <h2 className="section-title">Explore the widgets in action</h2>
          <p className="section-desc">
            These components query Stellar Testnet directly. Try a public account preset, or enter
            another testnet public key.
          </p>
        </div>

        <div className="showcase-controls">
          <div className="preset-controls" role="group" aria-label="Testnet demo presets">
            <button
              type="button"
              className="control-button"
              aria-pressed={publicKey === DEMO_PUBLIC_KEY}
              onClick={() => setPublicKey(DEMO_PUBLIC_KEY)}
            >
              Funded demo account
            </button>
            <button
              type="button"
              className="control-button"
              aria-pressed={publicKey === REFERENCE_PUBLIC_KEY}
              onClick={() => setPublicKey(REFERENCE_PUBLIC_KEY)}
            >
              Reference account
            </button>
          </div>
          <button
            type="button"
            className="control-button theme-button"
            aria-pressed={darkTheme}
            onClick={onThemeToggle}
          >
            Switch to {darkTheme ? 'light' : 'dark'} theme
          </button>
          <label className="public-key-field">
            <span>Testnet public key</span>
            <input
              value={publicKey}
              onChange={(event) => setPublicKey(event.target.value.trim())}
              spellCheck={false}
              autoComplete="off"
              aria-label="Testnet public key"
            />
          </label>
        </div>

        <div className="widget-preview" data-loom-theme={darkTheme ? 'dark' : 'light'}>
          <div className="preview-assets" aria-label="Example assets">
            <AssetBadge assetCode="XLM" />
            <AssetBadge assetCode="USDC" issuer={DEMO_USDC_ISSUER} />
          </div>
          <div className="preview-grid">
            <BalanceCard publicKey={publicKey} network="testnet" />
            <QRPaymentRequest destination={publicKey} amount="10" memo="Astral Loom demo" />
            <TransactionHistory publicKey={publicKey} network="testnet" limit={5} />
          </div>
          <p className="preview-note" role="note">
            Testnet only — no real funds involved.
          </p>
        </div>
      </div>
    </section>
  )
}

function QuickStart() {
  const [activeTab, setActiveTab] = useState<QuickStartTab>('kit')
  const [copyStatus, setCopyStatus] = useState('')
  const active = quickStarts[activeTab]
  const tabs = Object.keys(quickStarts) as QuickStartTab[]

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(active.code)
      setCopyStatus(`${active.label} quick start copied.`)
    } catch {
      setCopyStatus('Copy failed. Select the snippet and copy it manually.')
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const currentIndex = tabs.indexOf(activeTab)
    let nextIndex: number | undefined

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = tabs.length - 1

    if (nextIndex !== undefined) {
      event.preventDefault()
      setActiveTab(tabs[nextIndex])
      setCopyStatus('')
      document.getElementById(`quick-start-tab-${tabs[nextIndex]}`)?.focus()
    }
  }

  return (
    <section id="quick-start" className="section">
      <div className="container">
        <div className="section-header">
          <p className="section-label">Get Started</p>
          <h2 className="section-title">Choose your starting point</h2>
          <p className="section-desc">
            Install the SDK, CLI, or React widgets. Copy a tested starting snippet and build from
            there.
          </p>
        </div>
        <div className="quick-start">
          <div className="quick-start-tabs" role="tablist" aria-label="Package quick starts">
            {tabs.map((tab) => (
              <button
                type="button"
                role="tab"
                id={`quick-start-tab-${tab}`}
                aria-selected={activeTab === tab}
                aria-controls="quick-start-panel"
                tabIndex={activeTab === tab ? 0 : -1}
                key={tab}
                onClick={() => {
                  setActiveTab(tab)
                  setCopyStatus('')
                }}
                onKeyDown={handleTabKeyDown}
              >
                {quickStarts[tab].label}
              </button>
            ))}
          </div>
          <div
            id="quick-start-panel"
            role="tabpanel"
            aria-labelledby={`quick-start-tab-${activeTab}`}
            tabIndex={0}
          >
            <div className="code-bar">
              <span className="code-filename">{active.filename}</span>
              <button type="button" className="copy-button" onClick={() => void copySnippet()}>
                Copy snippet
              </button>
            </div>
            <pre className="quick-start-code">
              <code>{active.code}</code>
            </pre>
          </div>
          <p className="copy-status" role="status" aria-live="polite">
            {copyStatus}
          </p>
        </div>
      </div>
    </section>
  )
}

function WhyAstralLoom() {
  const features = [
    {
      icon: '🔑',
      title: 'Unified Wallet Interface',
      desc: 'One adapter interface for Freighter, Albedo, and xBull. Switch wallets without rewriting connection or signing logic.',
    },
    {
      icon: '💬',
      title: 'Human-Readable Errors',
      desc: 'Raw Horizon error codes mapped to clear messages like "Insufficient balance" or "Trustline not established".',
    },
    {
      icon: '⌨️',
      title: 'Batteries Included CLI',
      desc: 'Fund testnet accounts, check balances, and decode XDR — common dev tasks without leaving the terminal.',
    },
    {
      icon: '🧩',
      title: 'Drop-in UI Components',
      desc: 'React components that fetch live Horizon data out of the box. Balance cards, transaction history, and more.',
    },
  ]

  return (
    <section className="section">
      <div className="container">
        <div className="section-header">
          <p className="section-label">Why Astral Loom</p>
          <h2 className="section-title">Built for developers, not against them</h2>
          <p className="section-desc">
            Stop re-implementing wallet connections, error parsing, and transaction building for
            every new Stellar project.
          </p>
        </div>

        <div className="feature-grid">
          {features.map((f) => (
            <div className="feature-card" key={f.title}>
              <h3>
                <span className="icon">{f.icon}</span>
                {f.title}
              </h3>
              <p>{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function CodeSnippet() {
  return (
    <section className="section">
      <div className="container">
        <div className="code-section">
          <div>
            <p className="section-label">Integration</p>
            <h2 className="section-title">
              Clean APIs,
              <br />
              real transactions
            </h2>
            <p className="section-desc" style={{ marginBottom: '1.5rem' }}>
              Build, sign, and prepare Stellar &amp; Soroban transactions in a few lines. The SDK
              handles network configuration, wallet signing adapters, Soroban simulation assembly,
              and structured error mapping.
            </p>
            <a
              href={`${REPO}/astral-loom-kit#readme`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
            >
              Read the docs →
            </a>
          </div>

          <div className="code-block">
            <div className="code-bar">
              <span className="code-dot" />
              <span className="code-dot" />
              <span className="code-dot" />
              <span className="code-filename">payment.ts</span>
            </div>
            <pre className="code-pre">
              <span className="cm">{'// Build and sign a payment in seconds'}</span>
              {'\n'}
              <span className="kw">import</span>
              {' { '}
              <span className="fn">getNetwork</span>
              {', '}
              <span className="fn">buildPayment</span>
              {' } '}
              <span className="kw">from</span> <span className="str">'astral-loom-kit'</span>
              {';'}
              {'\n\n'}
              <span className="kw">const</span>
              {' network = '}
              <span className="fn">getNetwork</span>
              {'('}
              <span className="str">'testnet'</span>
              {');'}
              {'\n\n'}
              <span className="kw">const</span>
              {' tx = '}
              <span className="fn">buildPayment</span>
              {'({'}
              {'\n  '}
              <span className="op">source</span>
              {': sourceKeypair.'}
              <span className="fn">publicKey</span>
              {'(),'}
              {'\n  '}
              <span className="op">sourceSequence</span>
              {': '}
              <span className="str">'1234567890'</span>
              {','}
              {'\n  '}
              <span className="op">destination</span>
              {': '}
              <span className="str">'GDESTINATION...'</span>
              {','}
              {'\n  '}
              <span className="op">assetCode</span>
              {': '}
              <span className="str">'XLM'</span>
              {','}
              {'\n  '}
              <span className="op">amount</span>
              {': '}
              <span className="str">'10'</span>
              {','}
              {'\n  '}
              <span className="op">network</span>
              {': network.name,'}
              {'\n});'}
              {'\n\n'}
              <span className="cm">{'// Sign with any wallet adapter'}</span>
              {'\n'}
              <span className="kw">const</span>
              {' signed = '}
              <span className="kw">await</span>
              {' adapter.'}
              <span className="fn">signTransaction</span>
              {'(tx, network.name);'}
            </pre>
          </div>
        </div>
      </div>
    </section>
  )
}

function DemoCallout() {
  return (
    <section className="section">
      <div className="container">
        <div className="demo-callout">
          <p className="section-label">Live Demo</p>
          <h3>See it running on real testnet data</h3>
          <p>
            The widgets demo fetches live balances from the Stellar Horizon API — no mock data, no
            placeholders. Just a public key and real network responses.
          </p>
          <a href={DEMO} target="_blank" rel="noreferrer" className="btn btn-primary">
            View Live Demo
          </a>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <span className="footer-brand">Astral Loom</span>
          <span className="footer-tagline"> — Built for the Stellar ecosystem</span>
        </div>
        <div className="footer-links">
          <a href={REPO} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a href={NPM_KIT} target="_blank" rel="noreferrer">
            npm (kit)
          </a>
          <a href={NPM_WIDGETS} target="_blank" rel="noreferrer">
            npm (widgets)
          </a>
          <a href={DEMO} target="_blank" rel="noreferrer">
            Live Demo
          </a>
        </div>
      </div>
    </footer>
  )
}

function App() {
  const [darkTheme, setDarkTheme] = useState(true)

  return (
    <div className="site-shell" data-loom-theme={darkTheme ? 'dark' : 'light'}>
      <Nav />
      <main>
        <Hero />
        <hr className="divider" />
        <WhyAstralLoom />
        <hr className="divider" />
        <Toolkit />
        <hr className="divider" />
        <WidgetShowcase
          darkTheme={darkTheme}
          onThemeToggle={() => setDarkTheme((current) => !current)}
        />
        <hr className="divider" />
        <DemoCallout />
        <hr className="divider" />
        <QuickStart />
        <hr className="divider" />
        <CodeSnippet />
      </main>
      <Footer />
    </div>
  )
}

export default App
