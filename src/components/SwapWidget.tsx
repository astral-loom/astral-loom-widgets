import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './SwapWidget.css';

export interface SwapAsset { code: string; issuer?: string; }
export type SwapMode = 'send' | 'receive';
export interface SwapSubmitPayload {
  mode: SwapMode; sendAsset: SwapAsset; destAsset: SwapAsset;
  sendAmount: string; destAmount: string; minDestOrMaxSend: string;
  path: SwapAsset[]; slippageBps: number;
}
export interface SwapWidgetProps {
  horizonUrl?: string; defaultSendAsset?: SwapAsset; defaultDestAsset?: SwapAsset;
  slippagePresets?: number[]; debounceMs?: number;
  onSwap?: (payload: SwapSubmitPayload) => void;
}
interface QuoteState {
  loading: boolean; error: string | null;
  destAmount: string; sendAmount: string; path: SwapAsset[]; rate: string;
}
const DEFAULT_SEND: SwapAsset = { code: 'XLM' };
const DEFAULT_DEST: SwapAsset = { code: 'USDC' };
const DEFAULT_PRESETS = [10, 50, 100];

function assetLabel(a: SwapAsset): string { return a.issuer ? a.code : 'XLM'; }
function toBps(preset: number): number { return Math.round(preset * 100); }

export function SwapWidget({
  horizonUrl = 'https://horizon-testnet.stellar.org',
  defaultSendAsset = DEFAULT_SEND,
  defaultDestAsset = DEFAULT_DEST,
  slippagePresets = DEFAULT_PRESETS,
  debounceMs = 400,
  onSwap,
}: SwapWidgetProps) {
  const [sendAsset, setSendAsset] = useState<SwapAsset>(defaultSendAsset);
  const [destAsset, setDestAsset] = useState<SwapAsset>(defaultDestAsset);
  const [mode] = useState<SwapMode>('send');
  const [amount, setAmount] = useState('');
  const [slippageBps, setSlippageBps] = useState<number>(slippagePresets[0] ?? 10);
  const [customSlippage, setCustomSlippage] = useState('');
  const [quote, setQuote] = useState<QuoteState>({
    loading: false, error: null, destAmount: '', sendAmount: '', path: [], rate: '',
  });
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveSlippage = useMemo(() => {
    const c = Number(customSlippage);
    return customSlippage && !Number.isNaN(c) && c > 0 ? toBps(c) : slippageBps;
  }, [customSlippage, slippageBps]);

  const cancelPending = useCallback(() => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
  }, []);

  const fetchQuote = useCallback(async (id: number, controller: AbortController) => {
    const numeric = Number(amount);
    if (!amount || Number.isNaN(numeric) || numeric <= 0) {
      setQuote({ loading: false, error: null, destAmount: '', sendAmount: '', path: [], rate: '' });
      return;
    }
    setQuote((q) => ({ ...q, loading: true, error: null }));
    try {
      const base = `${horizonUrl.replace(/\/$/, '')}/paths`;
      const srcType = sendAsset.issuer ? 'credit_alphanum4' : 'native';
      const dstType = destAsset.issuer ? 'credit_alphanum4' : 'native';
      const url = mode === 'send'
        ? `${base}/strict-send?source_asset_type=${srcType}&source_asset_code=${encodeURIComponent(sendAsset.code)}&source_asset_issuer=${encodeURIComponent(sendAsset.issuer ?? '')}&source_amount=${encodeURIComponent(amount)}&destination_asset_type=${dstType}&destination_asset_code=${encodeURIComponent(destAsset.code)}&destination_asset_issuer=${encodeURIComponent(destAsset.issuer ?? '')}`
        : `${base}/strict-receive?source_asset_type=${srcType}&source_asset_code=${encodeURIComponent(sendAsset.code)}&source_asset_issuer=${encodeURIComponent(sendAsset.issuer ?? '')}&destination_asset_type=${dstType}&destination_asset_code=${encodeURIComponent(destAsset.code)}&destination_asset_issuer=${encodeURIComponent(destAsset.issuer ?? '')}&destination_amount=${encodeURIComponent(amount)}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`Horizon returned ${res.status}`);
      const data = await res.json() as {
        _embedded?: { records?: Array<Record<string, unknown>> };
        records?: Array<Record<string, unknown>>;
      };
      if (requestIdRef.current !== id) return;
      const list = (data._embedded?.records ?? data.records ?? []) as Array<{
        source_amount?: string; destination_amount?: string;
        path?: Array<{ asset_code?: string; asset_issuer?: string; asset_type?: string }>;
      }>;
      const best = list[0];
      if (!best) {
        setQuote({ loading: false, error: 'No liquidity path found', destAmount: '', sendAmount: '', path: [], rate: '' });
        return;
      }
      const hops = (best.path ?? []).map((p) =>
        p.asset_type === 'native' ? { code: 'XLM' } : { code: p.asset_code ?? '', issuer: p.asset_issuer });
      const sendAmt = best.source_amount ?? amount;
      const destAmt = best.destination_amount ?? amount;
      const rate = Number(sendAmt) > 0 ? (Number(destAmt) / Number(sendAmt)).toFixed(6) : '';
      setQuote({ loading: false, error: null, sendAmount: sendAmt, destAmount: destAmt, path: hops, rate });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      if (requestIdRef.current !== id) return;
      setQuote({ loading: false, error: (err as Error).message || 'Quote failed', destAmount: '', sendAmount: '', path: [], rate: '' });
    }
  }, [amount, destAsset, horizonUrl, mode, sendAsset]);

  useEffect(() => {
    cancelPending();
    if (!amount) { setQuote({ loading: false, error: null, destAmount: '', sendAmount: '', path: [], rate: '' }); return; }
    const id = ++requestIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    debounceRef.current = setTimeout(() => { void fetchQuote(id, controller); }, debounceMs);
    return () => { cancelPending(); };
  }, [amount, mode, sendAsset, destAsset, debounceMs, fetchQuote, cancelPending]);

  useEffect(() => () => cancelPending(), [cancelPending]);

  const flip = () => { setSendAsset(destAsset); setDestAsset(sendAsset); setAmount(''); };

  const boundValue = useMemo(() => {
    const amt = Number(mode === 'send' ? quote.destAmount : quote.sendAmount);
    if (!amt || Number.isNaN(amt)) return '';
    const f = effectiveSlippage / 10000;
    return mode === 'send' ? (amt * (1 - f)).toFixed(7) : (amt * (1 + f)).toFixed(7);
  }, [effectiveSlippage, mode, quote.destAmount, quote.sendAmount]);

  const canSubmit = Boolean(amount) && !quote.loading && !quote.error && quote.destAmount;
  const handleSubmit = () => {
    if (!canSubmit || !onSwap) return;
    onSwap({ mode, sendAsset, destAsset, sendAmount: quote.sendAmount || amount,
      destAmount: quote.destAmount || amount, minDestOrMaxSend: boundValue,
      path: quote.path, slippageBps: effectiveSlippage });
  };

  const routeText = quote.path.length > 0
    ? [assetLabel(sendAsset), ...quote.path.map(assetLabel), assetLabel(destAsset)].join(' -> ') : '';

  return (
    <section className="loom-swap" aria-label="Stellar DEX swap">
      <header className="loom-swap__header">
        <h2 className="loom-swap__title">Swap</h2>
        <button type="button" className="loom-swap__flip" onClick={flip} aria-label="Flip send and receive assets">Flip</button>
      </header>
      <div className="loom-swap__row">
        <label className="loom-swap__label" htmlFor="swap-send-asset">From</label>
        <input id="swap-send-asset" className="loom-swap__input" value={sendAsset.code}
          onChange={(e) => setSendAsset({ ...sendAsset, code: e.target.value.toUpperCase() })}
          aria-label="Send asset code" />
        <input className="loom-swap__input" value={amount}
          onChange={(e) => setAmount(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="Amount" />
      </div>
      <div className="loom-swap__row">
        <label className="loom-swap__label" htmlFor="swap-dest-asset">To</label>
        <input id="swap-dest-asset" className="loom-swap__input" value={destAsset.code}
          onChange={(e) => setDestAsset({ ...destAsset, code: e.target.value.toUpperCase() })}
          aria-label="Receive asset code" />
        <output className="loom-swap__output" aria-live="polite">
          {quote.loading ? 'Quoting...' : quote.destAmount || quote.sendAmount || '0.0'}
        </output>
      </div>
      <fieldset className="loom-swap__slippage">
        <legend>Slippage tolerance</legend>
        {slippagePresets.map((bps) => (
          <button key={bps} type="button"
            className={`loom-swap__preset${slippageBps === bps && !customSlippage ? ' is-active' : ''}`}
            onClick={() => { setSlippageBps(bps); setCustomSlippage(''); }}
            aria-pressed={slippageBps === bps && !customSlippage}>
            {(bps / 100).toFixed(1)}%
          </button>
        ))}
        <input className="loom-swap__input loom-swap__custom" value={customSlippage}
          onChange={(e) => setCustomSlippage(e.target.value)} placeholder="Custom %" inputMode="decimal"
          aria-label="Custom slippage percent" />
      </fieldset>
      {quote.error && <p className="loom-swap__error" role="alert">{quote.error}</p>}
      {routeText && <p className="loom-swap__route" aria-label="Swap route">Route: {routeText}</p>}
      {quote.rate && <p className="loom-swap__rate">Rate: 1 {assetLabel(sendAsset)} = {quote.rate} {assetLabel(destAsset)}</p>}
      {boundValue && <p className="loom-swap__bound">{mode === 'send' ? 'Minimum received' : 'Maximum sent'}: {boundValue}</p>}
      <button type="button" className="loom-swap__submit" disabled={!canSubmit} onClick={handleSubmit}>Swap</button>
    </section>
  );
}
export default SwapWidget;
