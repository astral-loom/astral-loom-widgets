import { useState } from 'react';
import { SorobanContractUI } from 'astral-loom-widgets';

const XLM_SAC_CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const DEMO_PUBLIC_KEY = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST';

interface ContractPreset {
  id: string;
  label: string;
  method: string;
  args: string;
}

const PRESETS: ContractPreset[] = [
  { id: 'symbol', label: 'Native XLM · symbol()', method: 'symbol', args: '' },
  { id: 'decimals', label: 'Native XLM · decimals()', method: 'decimals', args: '' },
  { id: 'name', label: 'Native XLM · name()', method: 'name', args: '' },
  {
    id: 'balance',
    label: 'Native XLM · balance(address)',
    method: 'balance',
    args: JSON.stringify(`address:${DEMO_PUBLIC_KEY}`),
  },
];

export function SorobanSandbox() {
  const [contractId, setContractId] = useState(XLM_SAC_CONTRACT_ID);
  const [selectedPreset, setSelectedPreset] = useState<string | null>('symbol');
  const [method, setMethod] = useState(PRESETS[0]!.method);
  const [args, setArgs] = useState(PRESETS[0]!.args);
  const [presetVersion, setPresetVersion] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  function selectPreset(preset: ContractPreset) {
    setContractId(XLM_SAC_CONTRACT_ID);
    setSelectedPreset(preset.id);
    setMethod(preset.method);
    setArgs(preset.args);
    setPresetVersion((version) => version + 1);
    setAnnouncement(`${preset.label} preset loaded. Review the arguments and simulate below.`);
  }

  return (
    <section className="sandbox" id="soroban-sandbox" aria-labelledby="sandbox-title">
      <p className="eyebrow">Stellar Testnet</p>
      <h2 id="sandbox-title">Soroban Sandbox</h2>
      <p className="sandbox-copy">
        Pick a verified Native XLM SAC preset to prefill a working contract ID, method, and
        arguments. You can edit the contract ID or invocation before simulating.
      </p>

      <fieldset className="sandbox-presets">
        <legend>Curated Native XLM SAC presets</legend>
        {PRESETS.map((preset) => (
          <button
            type="button"
            className="sandbox-preset"
            key={preset.id}
            aria-pressed={selectedPreset === preset.id}
            onClick={() => selectPreset(preset)}
          >
            {preset.label}
          </button>
        ))}
      </fieldset>

      <label className="sandbox-contract-label" htmlFor="sandbox-contract-id">
        Custom Soroban contract ID
        <input
          id="sandbox-contract-id"
          type="text"
          value={contractId}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setContractId(event.target.value);
            setSelectedPreset(null);
          }}
        />
      </label>

      <p className="sandbox-note" role="note">
        These are read-only Testnet simulations. They do not submit a transaction or charge gas, and
        they do not open a wallet popup.
      </p>

      <div className="sandbox-callout">
        <h3>Typed argument syntax</h3>
        <p>
          The Arguments field accepts comma-separated JSON values. Wrap each typed prefix in quotes:
        </p>
        <pre>
          <code>&quot;address:G...&quot;, &quot;i128:1000&quot;, &quot;symbol:transfer&quot;</code>
        </pre>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <SorobanContractUI
        key={presetVersion}
        className="sandbox-widget"
        contractId={contractId}
        network="testnet"
        initialMethod={method}
        initialArgs={args}
      />
    </section>
  );
}
