import { useMemo, useState } from 'react';
import 'astral-loom-widgets/styles.css';
import {
  AssetBadge,
  BalanceCard,
  EmbedGenerator,
  QRPaymentRequest,
  SorobanContractUI,
  TransactionHistory,
  parseEmbedSearchParams,
  type EmbedConfig,
} from 'astral-loom-widgets';
import { SorobanSandbox } from './SorobanSandbox';
import './styles/theme.css';
import './App.css';

const DEMO_PUBLIC_KEY = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST';
const DEMO_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const DEMO_CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

function renderEmbeddedWidget(config: EmbedConfig) {
  switch (config.widget) {
    case 'BalanceCard': {
      const p = config.props;
      return (
        <BalanceCard
          publicKey={p.publicKey}
          network={p.network}
          {...(p.horizonUrl ? { horizonUrl: p.horizonUrl } : {})}
          {...(p.className ? { className: p.className } : {})}
        />
      );
    }
    case 'TransactionHistory': {
      const p = config.props;
      return (
        <TransactionHistory
          publicKey={p.publicKey}
          network={p.network}
          limit={p.limit}
          {...(p.horizonUrl ? { horizonUrl: p.horizonUrl } : {})}
          {...(p.className ? { className: p.className } : {})}
        />
      );
    }
    case 'QRPaymentRequest': {
      const p = config.props;
      return (
        <QRPaymentRequest
          destination={p.destination}
          size={p.size}
          {...(p.amount ? { amount: p.amount } : {})}
          {...(p.assetCode ? { assetCode: p.assetCode } : {})}
          {...(p.assetIssuer ? { assetIssuer: p.assetIssuer } : {})}
          {...(p.memo ? { memo: p.memo } : {})}
          {...(p.className ? { className: p.className } : {})}
        />
      );
    }
    case 'AssetBadge': {
      const p = config.props;
      return (
        <AssetBadge
          assetCode={p.assetCode}
          size={p.size}
          {...(p.issuer ? { issuer: p.issuer } : {})}
          {...(p.iconUrl ? { iconUrl: p.iconUrl } : {})}
          {...(p.className ? { className: p.className } : {})}
        />
      );
    }
    case 'SorobanContractUI': {
      const p = config.props;
      return (
        <SorobanContractUI
          contractId={p.contractId}
          network={p.network}
          {...(p.rpcUrl ? { rpcUrl: p.rpcUrl } : {})}
          {...(p.className ? { className: p.className } : {})}
        />
      );
    }
  }
}

function App() {
  const [publicKey, setPublicKey] = useState(DEMO_PUBLIC_KEY);
  const [darkTheme, setDarkTheme] = useState(true);

  const embedConfig = useMemo(() => {
    if (typeof window === 'undefined') return null
    return parseEmbedSearchParams(window.location.search)
  }, [])

  if (embedConfig) {
    return (
      <div
        data-loom-theme={embedConfig.theme}
        style={{
          minHeight: '100vh',
          padding: '16px',
          background: 'var(--loom-bg)',
          color: 'var(--loom-text)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
        }}
      >
        {renderEmbeddedWidget(embedConfig)}
      </div>
    )
  }

  return (
    <div className="page" data-loom-theme={darkTheme ? 'dark' : 'light'}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="header">
        <div className="header-inner">
          <span className="logo">Astral Loom Widgets</span>
          <nav className="header-links" aria-label="Main navigation">
            <button
              type="button"
              aria-label={`Switch to ${darkTheme ? 'light' : 'dark'} theme`}
              onClick={() => setDarkTheme((prev) => !prev)}
              style={{
                background: 'transparent',
                border: '1px solid currentColor',
                color: 'inherit',
                borderRadius: '6px',
                padding: '4px 10px',
                cursor: 'pointer',
              }}
            >
              {darkTheme ? 'Light Mode' : 'Dark Mode'}
            </button>
            <a
              href="https://github.com/astral-loom/astral-loom-widgets"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            <a
              href="https://www.npmjs.com/package/astral-loom-widgets"
              target="_blank"
              rel="noreferrer"
            >
              npm
            </a>
          </nav>
        </div>
      </header>

      <main className="main" id="main-content">
        <section className="intro">
          <h1>Astral Loom Widgets</h1>
          <p>
            Interactive live showcase and embed generator for all five Stellar &amp; Soroban React
            widgets querying Stellar Testnet directly.
          </p>
          <div
            style={{
              display: 'flex',
              gap: '8px',
              flexWrap: 'wrap',
              justifyContent: 'center',
              marginTop: '12px',
            }}
          >
            <AssetBadge assetCode="XLM" />
            <AssetBadge assetCode="USDC" issuer={DEMO_USDC_ISSUER} />
          </div>
          <div style={{ marginTop: '16px' }}>
            <input
              type="text"
              value={publicKey}
              onChange={(e) => setPublicKey(e.target.value.trim())}
              aria-label="Stellar Testnet Public Key"
              style={{ width: '100%', maxWidth: '520px', padding: '8px 10px', borderRadius: '6px' }}
            />
          </div>
        </section>

        <section style={{ width: '100%', maxWidth: '1040px', marginBottom: '28px' }}>
          <EmbedGenerator initialTheme={darkTheme ? 'dark' : 'light'} />
        </section>

        <section
          className="card-container"
          style={{
            display: 'grid',
            gap: '20px',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            width: '100%',
            maxWidth: '1040px',
            alignItems: 'start',
          }}
        >
          <BalanceCard publicKey={publicKey} network="testnet" />
          <QRPaymentRequest destination={publicKey} amount="25" memo="Astral Loom Demo" />
          <SorobanContractUI contractId={DEMO_CONTRACT_ID} network="testnet" />
        </section>

        <section style={{ width: '100%', maxWidth: '1040px', marginTop: '24px' }}>
          <TransactionHistory publicKey={publicKey} network="testnet" limit={5} />
        </section>

        <SorobanSandbox />

        <p className="disclaimer">Testnet demo — no real funds involved.</p>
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
  );
}

export default App;
