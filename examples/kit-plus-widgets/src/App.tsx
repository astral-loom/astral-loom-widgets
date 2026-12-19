import { useState } from 'react';
import {
  AlbedoAdapter,
  FreighterAdapter,
  jsToScVal,
  mapStellarError,
  readContract,
  SIMULATION_SOURCE_ACCOUNT,
  type NetworkName,
  type StellarKitError,
  type WalletAdapter,
  XBullAdapter,
} from 'astral-loom-kit';
import {
  BalanceCard,
  QRPaymentRequest,
  SorobanContractUI,
  TransactionHistory,
} from 'astral-loom-widgets';
import 'astral-loom-widgets/styles.css';
import './styles/theme.css';
import './styles/app.css';

const DEMO_PUBLIC_KEY = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST';
const DEMO_CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const NETWORK: NetworkName = 'testnet';

type WalletName = 'Freighter' | 'Albedo' | 'xBull';

interface ConnectedWallet {
  adapter: WalletAdapter;
  name: WalletName;
  publicKey: string;
}

function createAdapter(wallet: WalletName): WalletAdapter {
  switch (wallet) {
    case 'Freighter':
      return new FreighterAdapter();
    case 'Albedo':
      return new AlbedoAdapter();
    case 'xBull':
      return new XBullAdapter();
  }
}

function displayResult(value: unknown): string {
  return (
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'bigint' ? item.toString() : item,
    ) ?? String(value)
  );
}

export default function App() {
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [connecting, setConnecting] = useState<WalletName | null>(null);
  const [darkTheme, setDarkTheme] = useState(false);
  const [error, setError] = useState<StellarKitError | null>(null);
  const [contractId, setContractId] = useState(DEMO_CONTRACT_ID);
  const [method, setMethod] = useState('hello');
  const [argument, setArgument] = useState('');
  const [readResult, setReadResult] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const publicKey = wallet?.publicKey ?? DEMO_PUBLIC_KEY;

  async function connect(walletName: WalletName) {
    setConnecting(walletName);
    setError(null);
    try {
      const adapter = createAdapter(walletName);
      const address = await adapter.connect();
      setWallet({ adapter, name: walletName, publicKey: address });
    } catch (cause: unknown) {
      setError(mapStellarError(cause));
    } finally {
      setConnecting(null);
    }
  }

  function disconnect() {
    void wallet?.adapter.disconnect?.();
    setWallet(null);
    setError(null);
  }

  async function runRead() {
    setReading(true);
    setError(null);
    setReadResult(null);
    try {
      const result = await readContract({
        contractId,
        method,
        args: argument.trim() ? [jsToScVal(argument.trim(), 'string')] : [],
        network: NETWORK,
        source: wallet?.publicKey ?? SIMULATION_SOURCE_ACCOUNT,
      });
      setReadResult(displayResult(result));
    } catch (cause: unknown) {
      setError(mapStellarError(cause));
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="app-shell" data-loom-theme={darkTheme ? 'dark' : 'light'}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <a className="brand" href="#main-content">
          Astral Loom <span>Kit + Widgets</span>
        </a>
        <button
          type="button"
          className="theme-toggle"
          aria-pressed={darkTheme}
          onClick={() => setDarkTheme((current) => !current)}
        >
          Switch to {darkTheme ? 'light' : 'dark'} theme
        </button>
      </header>

      <main id="main-content">
        <section className="hero" aria-labelledby="page-title">
          <p className="eyebrow">React 19 · Vite · Stellar Testnet</p>
          <h1 id="page-title">Wallet connections meet your Stellar UI</h1>
          <p>
            Connect with Astral Loom Kit, then use the account in Astral Loom Widgets. No connection
            is needed to explore the testnet demo.
          </p>
        </section>

        <section className="wallet-panel" aria-labelledby="wallet-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Wallet adapters</p>
              <h2 id="wallet-title">Connect a wallet</h2>
            </div>
            {wallet && (
              <button type="button" className="secondary-button" onClick={disconnect}>
                Disconnect {wallet.name}
              </button>
            )}
          </div>
          <div className="wallet-actions" aria-label="Available wallets">
            {(['Freighter', 'Albedo', 'xBull'] as const).map((walletName) => (
              <button
                type="button"
                key={walletName}
                onClick={() => void connect(walletName)}
                disabled={connecting !== null}
                aria-busy={connecting === walletName}
              >
                {connecting === walletName ? `Connecting ${walletName}…` : `Connect ${walletName}`}
              </button>
            ))}
          </div>
          <p className="wallet-status" role="status" aria-live="polite">
            {wallet
              ? `Connected to ${wallet.name}: ${wallet.publicKey}`
              : `Using a public testnet demo account: ${DEMO_PUBLIC_KEY}`}
          </p>
        </section>

        {error && (
          <div className="error-banner" role="alert" aria-live="assertive">
            <div>
              <strong>{error.code}</strong>
              <p>{error.message}</p>
            </div>
            <button
              type="button"
              className="dismiss-error"
              aria-label="Dismiss error"
              onClick={() => setError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        <section className="widget-grid" aria-label="Stellar account widgets">
          <BalanceCard publicKey={publicKey} network={NETWORK} />
          <QRPaymentRequest destination={publicKey} amount="10" memo="Astral Loom starter" />
          <SorobanContractUI contractId={DEMO_CONTRACT_ID} network={NETWORK} />
          <TransactionHistory publicKey={publicKey} network={NETWORK} limit={5} />
        </section>

        <section className="read-panel" aria-labelledby="read-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Astral Loom Kit · Soroban</p>
              <h2 id="read-title">Try a read-only contract call</h2>
            </div>
          </div>
          <p>
            This form calls <code>readContract</code> with <code>jsToScVal</code> for an optional
            string argument. Calls run only when you submit.
          </p>
          <form
            className="read-form"
            onSubmit={(event) => {
              event.preventDefault();
              void runRead();
            }}
          >
            <label>
              Contract ID
              <input
                required
                value={contractId}
                onChange={(event) => setContractId(event.target.value.trim())}
                autoComplete="off"
              />
            </label>
            <label>
              Method
              <input
                required
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              String argument <span>(optional)</span>
              <input
                value={argument}
                onChange={(event) => setArgument(event.target.value)}
                autoComplete="off"
              />
            </label>
            <button type="submit" disabled={reading || !method.trim()}>
              {reading ? 'Reading…' : 'Read contract'}
            </button>
          </form>
          {readResult !== null && (
            <pre className="read-result" aria-live="polite">
              {readResult}
            </pre>
          )}
        </section>
      </main>

      <footer className="site-footer">
        <p>
          Testnet example. Wallet extension availability is required for Freighter and xBull; Albedo
          opens its signing flow in the browser.
        </p>
      </footer>
    </div>
  );
}
