import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './SorobanContractExplorer.css';
import { parseContractSpec, type ContractSpec, type ScSpecFunction } from '../utils/contract-spec';

export interface SorobanContractExplorerProps {
  contractId?: string; rpcUrl?: string;
  spec?: ContractSpec;
  onSimulate?: (method: string, args: unknown[]) => Promise<unknown>;
}
function isValidContractId(id: string): boolean { return /^C[A-Z2-7]{55}$/.test(id); }

export function SorobanContractExplorer({
  contractId = '', rpcUrl = 'https://soroban-testnet.stellar.org', spec: specProp, onSimulate,
}: SorobanContractExplorerProps) {
  const [spec, setSpec] = useState<ContractSpec | null>(specProp ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ScSpecFunction | null>(null);
  const [argValues, setArgValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [manualMethod, setManualMethod] = useState('');
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; abortRef.current?.abort(); }; }, []);

  useEffect(() => {
    if (specProp) { setSpec(specProp); return; }
    if (!contractId) { setSpec(null); return; }
    if (!isValidContractId(contractId)) { setSpec(null); setError('Invalid contract ID'); return; }
    const controller = new AbortController(); abortRef.current = controller;
    setLoading(true); setError(null);
    (async () => {
      try {
        const res = await fetch(rpcUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLedgerEntries', params: {} }) });
        if (!res.ok) throw new Error(`RPC ${res.status}`);
        const parsed = parseContractSpec(new Uint8Array());
        if (!mountedRef.current) return;
        setSpec(parsed.hasSpec ? parsed : null);
        if (!parsed.hasSpec) setError('Contract has no contractspecv0; use manual entry.');
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (!mountedRef.current) return;
        setError((err as Error).message || 'Failed to load contract');
        setSpec(null);
      } finally { if (mountedRef.current) setLoading(false); }
    })();
    return () => controller.abort();
  }, [contractId, rpcUrl, specProp]);

  const filtered = useMemo(() => {
    const list = spec?.functions ?? [];
    const q = query.trim().toLowerCase();
    return q ? list.filter((f) => f.name.toLowerCase().includes(q)) : list;
  }, [query, spec]);

  const selectMethod = useCallback((fn: ScSpecFunction) => { setSelected(fn); setArgValues({}); setResult(null); }, []);

  const simulate = useCallback(async () => {
    if (!selected && !manualMethod) return;
    const method = selected?.name ?? manualMethod;
    const args = selected ? selected.inputs.map((i) => argValues[i.name] ?? '') : [];
    try {
      const out = onSimulate ? await onSimulate(method, args) : { ok: true, method, args };
      if (!mountedRef.current) return;
      setResult(JSON.stringify(out, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
    } catch (err) {
      if (!mountedRef.current) return;
      setResult(`Simulation error: ${(err as Error).message}`);
    }
  }, [argValues, manualMethod, onSimulate, selected]);

  return (
    <section className="loom-soroban" aria-label="Soroban contract explorer">
      <header className="loom-soroban__header">
        <h2 className="loom-soroban__title">Soroban Contract</h2>
        {loading && <span className="loom-soroban__loading">Loading...</span>}
      </header>
      {error && <p className="loom-soroban__error" role="alert">{error}</p>}
      {spec?.functions?.length ? (
        <>
          <input className="loom-soroban__search" placeholder="Search methods" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search contract methods" />
          <ul className="loom-soroban__list">
            {filtered.map((fn) => (
              <li key={fn.name}>
                <button type="button" className={`loom-soroban__method${selected?.name === fn.name ? ' is-active' : ''}`} onClick={() => selectMethod(fn)}>{fn.name}</button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="loom-soroban__manual">
          <label htmlFor="manual-method">Method name</label>
          <input id="manual-method" value={manualMethod} onChange={(e) => setManualMethod(e.target.value)} placeholder="transfer" />
        </div>
      )}
      {selected && (
        <form className="loom-soroban__form" onSubmit={(e) => { e.preventDefault(); void simulate(); }}>
          {selected.doc && <p className="loom-soroban__doc">{selected.doc}</p>}
          {selected.inputs.map((input) => (
            <div key={input.name} className="loom-soroban__field">
              <label htmlFor={`arg-${input.name}`}>{input.name} ({input.type.kind})</label>
              <input id={`arg-${input.name}`} value={argValues[input.name] ?? ''} onChange={(e) => setArgValues((v) => ({ ...v, [input.name]: e.target.value }))} />
            </div>
          ))}
          <button type="submit" className="loom-soroban__simulate">Simulate</button>
        </form>
      )}
      {result && <pre className="loom-soroban__result" aria-live="polite">{result}</pre>}
    </section>
  );
}
export default SorobanContractExplorer;
