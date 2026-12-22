import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { NetworkName } from '../network';
import { AssetBadge } from './AssetBadge';
import { BalanceCard } from './BalanceCard';
import { QRPaymentRequest } from './QRPaymentRequest';
import { SorobanContractUI } from './SorobanContractUI';
import { TransactionHistory } from './TransactionHistory';
import {
  WIDGET_TYPES,
  buildEmbedSearchParams,
  generateIframeSnippet,
  generateJsxSnippet,
  getDefaultWidgetProps,
  sanitizeEmbedBaseUrl,
  type AssetBadgeConfig,
  type BalanceCardConfig,
  type EmbedConfig,
  type QRPaymentRequestConfig,
  type SorobanContractUIConfig,
  type ThemeMode,
  type TransactionHistoryConfig,
  type WidgetConfigMap,
  type WidgetType,
} from '../embed/generateSnippet';
import './EmbedGenerator.css';

export interface EmbedGeneratorProps {
  /** Initial widget selected in the workspace */
  initialWidget?: WidgetType;
  /** Initial theme for preview and generated code */
  initialTheme?: ThemeMode;
  /** Base URL used for generated iframe src and live iframe sandbox */
  embedBaseUrl?: string;
  /** Optional extra CSS class */
  className?: string;
}

type CodeFormat = 'jsx' | 'iframe';
type PreviewMode = 'direct' | 'iframe';

const NETWORK_OPTIONS: NetworkName[] = ['testnet', 'mainnet', 'futurenet'];

export function EmbedGenerator({
  initialWidget = 'BalanceCard',
  initialTheme = 'dark',
  embedBaseUrl,
  className = '',
}: EmbedGeneratorProps): React.ReactElement {
  const idPrefix = useId();
  const [selectedWidget, setSelectedWidget] = useState<WidgetType>(initialWidget);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [widgetProps, setWidgetProps] = useState<WidgetConfigMap>(() => getDefaultWidgetProps());
  const [codeFormat, setCodeFormat] = useState<CodeFormat>('jsx');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('direct');
  const [copied, setCopied] = useState(false);
  const [copyStatusMessage, setCopyStatusMessage] = useState('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const resolvedEmbedBaseUrl = useMemo(() => {
    if (embedBaseUrl) return sanitizeEmbedBaseUrl(embedBaseUrl);
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null'
    ) {
      return sanitizeEmbedBaseUrl(window.location.origin);
    }
    return sanitizeEmbedBaseUrl();
  }, [embedBaseUrl]);

  const currentConfig: EmbedConfig = useMemo(() => {
    switch (selectedWidget) {
      case 'BalanceCard':
        return { widget: 'BalanceCard', theme, props: widgetProps.BalanceCard };
      case 'TransactionHistory':
        return { widget: 'TransactionHistory', theme, props: widgetProps.TransactionHistory };
      case 'QRPaymentRequest':
        return { widget: 'QRPaymentRequest', theme, props: widgetProps.QRPaymentRequest };
      case 'AssetBadge':
        return { widget: 'AssetBadge', theme, props: widgetProps.AssetBadge };
      case 'SorobanContractUI':
        return { widget: 'SorobanContractUI', theme, props: widgetProps.SorobanContractUI };
    }
  }, [selectedWidget, theme, widgetProps]);

  const generatedCode = useMemo(() => {
    if (codeFormat === 'iframe') {
      return generateIframeSnippet(currentConfig, resolvedEmbedBaseUrl);
    }
    return generateJsxSnippet(currentConfig);
  }, [codeFormat, currentConfig, resolvedEmbedBaseUrl]);

  const iframeSandboxSrc = useMemo(() => {
    const normalizedBase = resolvedEmbedBaseUrl.replace(/\/+$/, '');
    return `${normalizedBase}/?${buildEmbedSearchParams(currentConfig)}`;
  }, [currentConfig, resolvedEmbedBaseUrl]);

  function updateProp<W extends WidgetType, K extends keyof WidgetConfigMap[W]>(
    widget: W,
    key: K,
    value: WidgetConfigMap[W][K],
  ) {
    setWidgetProps((prev) => ({
      ...prev,
      [widget]: {
        ...prev[widget],
        [key]: value,
      },
    }));
  }

  async function handleCopyCode() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedCode);
      }
      if (!mountedRef.current) return;

      setCopied(true);
      setCopyStatusMessage(
        `${codeFormat === 'jsx' ? 'React JSX' : 'HTML iframe'} code copied to clipboard.`,
      );
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) {
          setCopied(false);
        }
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
      setCopyStatusMessage('Unable to copy code automatically.');
    }
  }

  function renderWidgetPreview(): React.ReactElement {
    switch (selectedWidget) {
      case 'BalanceCard': {
        const p = widgetProps.BalanceCard;
        return (
          <BalanceCard
            publicKey={p.publicKey}
            network={p.network}
            {...(p.horizonUrl.trim() ? { horizonUrl: p.horizonUrl.trim() } : {})}
            {...(p.className.trim() ? { className: p.className.trim() } : {})}
          />
        );
      }
      case 'TransactionHistory': {
        const p = widgetProps.TransactionHistory;
        return (
          <TransactionHistory
            publicKey={p.publicKey}
            network={p.network}
            limit={p.limit}
            {...(p.horizonUrl.trim() ? { horizonUrl: p.horizonUrl.trim() } : {})}
            {...(p.className.trim() ? { className: p.className.trim() } : {})}
          />
        );
      }
      case 'QRPaymentRequest': {
        const p = widgetProps.QRPaymentRequest;
        return (
          <QRPaymentRequest
            destination={p.destination}
            size={p.size}
            {...(p.amount.trim() ? { amount: p.amount.trim() } : {})}
            {...(p.assetCode.trim() ? { assetCode: p.assetCode.trim() } : {})}
            {...(p.assetIssuer.trim() ? { assetIssuer: p.assetIssuer.trim() } : {})}
            {...(p.memo.trim() ? { memo: p.memo.trim() } : {})}
            {...(p.className.trim() ? { className: p.className.trim() } : {})}
          />
        );
      }
      case 'AssetBadge': {
        const p = widgetProps.AssetBadge;
        return (
          <AssetBadge
            assetCode={p.assetCode}
            size={p.size}
            {...(p.issuer.trim() ? { issuer: p.issuer.trim() } : {})}
            {...(p.iconUrl.trim() ? { iconUrl: p.iconUrl.trim() } : {})}
            {...(p.className.trim() ? { className: p.className.trim() } : {})}
          />
        );
      }
      case 'SorobanContractUI': {
        const p = widgetProps.SorobanContractUI;
        return (
          <SorobanContractUI
            contractId={p.contractId}
            network={p.network}
            {...(p.rpcUrl.trim() ? { rpcUrl: p.rpcUrl.trim() } : {})}
            {...(p.className.trim() ? { className: p.className.trim() } : {})}
          />
        );
      }
    }
  }

  function renderPropControls(): React.ReactElement {
    switch (selectedWidget) {
      case 'BalanceCard': {
        const p: BalanceCardConfig = widgetProps.BalanceCard;
        return (
          <>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-bc-pk`}>
                publicKey
              </label>
              <input
                id={`${idPrefix}-bc-pk`}
                className="loom-embed-input"
                type="text"
                value={p.publicKey}
                onChange={(e) => updateProp('BalanceCard', 'publicKey', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-bc-net`}>
                network
              </label>
              <select
                id={`${idPrefix}-bc-net`}
                className="loom-embed-select"
                value={p.network}
                onChange={(e) =>
                  updateProp('BalanceCard', 'network', e.target.value as NetworkName)
                }
              >
                {NETWORK_OPTIONS.map((net) => (
                  <option key={net} value={net}>
                    {net}
                  </option>
                ))}
              </select>
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-bc-horizon`}>
                horizonUrl (optional)
              </label>
              <input
                id={`${idPrefix}-bc-horizon`}
                className="loom-embed-input"
                type="url"
                placeholder="https://horizon-testnet.stellar.org"
                value={p.horizonUrl}
                onChange={(e) => updateProp('BalanceCard', 'horizonUrl', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-bc-class`}>
                className (optional)
              </label>
              <input
                id={`${idPrefix}-bc-class`}
                className="loom-embed-input"
                type="text"
                value={p.className}
                onChange={(e) => updateProp('BalanceCard', 'className', e.target.value)}
              />
            </div>
          </>
        );
      }
      case 'TransactionHistory': {
        const p: TransactionHistoryConfig = widgetProps.TransactionHistory;
        return (
          <>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-th-pk`}>
                publicKey
              </label>
              <input
                id={`${idPrefix}-th-pk`}
                className="loom-embed-input"
                type="text"
                value={p.publicKey}
                onChange={(e) => updateProp('TransactionHistory', 'publicKey', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-th-net`}>
                network
              </label>
              <select
                id={`${idPrefix}-th-net`}
                className="loom-embed-select"
                value={p.network}
                onChange={(e) =>
                  updateProp('TransactionHistory', 'network', e.target.value as NetworkName)
                }
              >
                {NETWORK_OPTIONS.map((net) => (
                  <option key={net} value={net}>
                    {net}
                  </option>
                ))}
              </select>
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-th-limit`}>
                limit
              </label>
              <input
                id={`${idPrefix}-th-limit`}
                className="loom-embed-input"
                type="number"
                min={1}
                max={50}
                value={p.limit}
                onChange={(e) =>
                  updateProp(
                    'TransactionHistory',
                    'limit',
                    Math.max(1, Number(e.target.value) || 1),
                  )
                }
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-th-horizon`}>
                horizonUrl (optional)
              </label>
              <input
                id={`${idPrefix}-th-horizon`}
                className="loom-embed-input"
                type="url"
                placeholder="https://horizon-testnet.stellar.org"
                value={p.horizonUrl}
                onChange={(e) => updateProp('TransactionHistory', 'horizonUrl', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-th-class`}>
                className (optional)
              </label>
              <input
                id={`${idPrefix}-th-class`}
                className="loom-embed-input"
                type="text"
                value={p.className}
                onChange={(e) => updateProp('TransactionHistory', 'className', e.target.value)}
              />
            </div>
          </>
        );
      }
      case 'QRPaymentRequest': {
        const p: QRPaymentRequestConfig = widgetProps.QRPaymentRequest;
        return (
          <>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-dest`}>
                destination
              </label>
              <input
                id={`${idPrefix}-qr-dest`}
                className="loom-embed-input"
                type="text"
                value={p.destination}
                onChange={(e) => updateProp('QRPaymentRequest', 'destination', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-amount`}>
                amount (optional)
              </label>
              <input
                id={`${idPrefix}-qr-amount`}
                className="loom-embed-input"
                type="text"
                value={p.amount}
                onChange={(e) => updateProp('QRPaymentRequest', 'amount', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-asset`}>
                assetCode
              </label>
              <input
                id={`${idPrefix}-qr-asset`}
                className="loom-embed-input"
                type="text"
                value={p.assetCode}
                onChange={(e) => updateProp('QRPaymentRequest', 'assetCode', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-issuer`}>
                assetIssuer (for non-XLM)
              </label>
              <input
                id={`${idPrefix}-qr-issuer`}
                className="loom-embed-input"
                type="text"
                value={p.assetIssuer}
                onChange={(e) => updateProp('QRPaymentRequest', 'assetIssuer', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-memo`}>
                memo (optional)
              </label>
              <input
                id={`${idPrefix}-qr-memo`}
                className="loom-embed-input"
                type="text"
                value={p.memo}
                onChange={(e) => updateProp('QRPaymentRequest', 'memo', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-qr-size`}>
                size (px)
              </label>
              <input
                id={`${idPrefix}-qr-size`}
                className="loom-embed-input"
                type="number"
                min={100}
                max={400}
                value={p.size}
                onChange={(e) =>
                  updateProp(
                    'QRPaymentRequest',
                    'size',
                    Math.max(100, Number(e.target.value) || 200),
                  )
                }
              />
            </div>
          </>
        );
      }
      case 'AssetBadge': {
        const p: AssetBadgeConfig = widgetProps.AssetBadge;
        return (
          <>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-ab-code`}>
                assetCode
              </label>
              <input
                id={`${idPrefix}-ab-code`}
                className="loom-embed-input"
                type="text"
                value={p.assetCode}
                onChange={(e) => updateProp('AssetBadge', 'assetCode', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-ab-issuer`}>
                issuer (optional for XLM)
              </label>
              <input
                id={`${idPrefix}-ab-issuer`}
                className="loom-embed-input"
                type="text"
                value={p.issuer}
                onChange={(e) => updateProp('AssetBadge', 'issuer', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-ab-icon`}>
                iconUrl (optional)
              </label>
              <input
                id={`${idPrefix}-ab-icon`}
                className="loom-embed-input"
                type="url"
                value={p.iconUrl}
                onChange={(e) => updateProp('AssetBadge', 'iconUrl', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-ab-size`}>
                size
              </label>
              <select
                id={`${idPrefix}-ab-size`}
                className="loom-embed-select"
                value={p.size}
                onChange={(e) =>
                  updateProp('AssetBadge', 'size', e.target.value as 'sm' | 'md' | 'lg')
                }
              >
                <option value="sm">sm</option>
                <option value="md">md</option>
                <option value="lg">lg</option>
              </select>
            </div>
          </>
        );
      }
      case 'SorobanContractUI': {
        const p: SorobanContractUIConfig = widgetProps.SorobanContractUI;
        return (
          <>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-sc-id`}>
                contractId
              </label>
              <input
                id={`${idPrefix}-sc-id`}
                className="loom-embed-input"
                type="text"
                value={p.contractId}
                onChange={(e) => updateProp('SorobanContractUI', 'contractId', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-sc-net`}>
                network
              </label>
              <select
                id={`${idPrefix}-sc-net`}
                className="loom-embed-select"
                value={p.network}
                onChange={(e) =>
                  updateProp('SorobanContractUI', 'network', e.target.value as NetworkName)
                }
              >
                {NETWORK_OPTIONS.map((net) => (
                  <option key={net} value={net}>
                    {net}
                  </option>
                ))}
              </select>
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-sc-rpc`}>
                rpcUrl (optional)
              </label>
              <input
                id={`${idPrefix}-sc-rpc`}
                className="loom-embed-input"
                type="url"
                placeholder="https://soroban-testnet.stellar.org"
                value={p.rpcUrl}
                onChange={(e) => updateProp('SorobanContractUI', 'rpcUrl', e.target.value)}
              />
            </div>
            <div className="loom-embed-field">
              <label className="loom-embed-label" htmlFor={`${idPrefix}-sc-class`}>
                className (optional)
              </label>
              <input
                id={`${idPrefix}-sc-class`}
                className="loom-embed-input"
                type="text"
                value={p.className}
                onChange={(e) => updateProp('SorobanContractUI', 'className', e.target.value)}
              />
            </div>
          </>
        );
      }
    }
  }

  return (
    <section
      className={`loom-embed-generator ${className}`.trim()}
      data-loom-theme={theme}
      aria-label="Widget Embed and Code Generator"
    >
      <div className="loom-embed-header">
        <h2 className="loom-embed-title">Widget Embed &amp; Code Generator</h2>
        <div className="loom-embed-tabs" role="tablist" aria-label="Select widget">
          {WIDGET_TYPES.map((widget) => (
            <button
              key={widget}
              type="button"
              role="tab"
              aria-selected={selectedWidget === widget}
              className={`loom-embed-tab ${selectedWidget === widget ? 'loom-embed-tab--active' : ''}`.trim()}
              onClick={() => setSelectedWidget(widget)}
            >
              {widget}
            </button>
          ))}
        </div>
      </div>

      <div className="loom-embed-body">
        <div className="loom-embed-controls">
          <h3 className="loom-embed-section-title">Configuration</h3>

          <div className="loom-embed-field">
            <label className="loom-embed-label" htmlFor={`${idPrefix}-theme`}>
              theme
            </label>
            <select
              id={`${idPrefix}-theme`}
              className="loom-embed-select"
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeMode)}
            >
              <option value="light">light</option>
              <option value="dark">dark</option>
            </select>
          </div>

          {renderPropControls()}
        </div>

        <div className="loom-embed-output">
          <div className="loom-embed-preview-card">
            <div className="loom-embed-panel-header">
              <h3 className="loom-embed-section-title">Live Preview</h3>
              <div className="loom-embed-tabs" role="tablist" aria-label="Preview mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === 'direct'}
                  className={`loom-embed-tab ${previewMode === 'direct' ? 'loom-embed-tab--active' : ''}`.trim()}
                  onClick={() => setPreviewMode('direct')}
                >
                  Direct Preview
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewMode === 'iframe'}
                  className={`loom-embed-tab ${previewMode === 'iframe' ? 'loom-embed-tab--active' : ''}`.trim()}
                  onClick={() => setPreviewMode('iframe')}
                >
                  Iframe Sandbox
                </button>
              </div>
            </div>

            {previewMode === 'direct' ? (
              <div className="loom-embed-preview-stage" data-loom-theme={theme}>
                {renderWidgetPreview()}
              </div>
            ) : (
              <iframe
                className="loom-embed-iframe"
                src={iframeSandboxSrc}
                title={`Live Iframe Sandbox for ${selectedWidget}`}
                height={selectedWidget === 'AssetBadge' ? 110 : 380}
                sandbox="allow-scripts"
              />
            )}
          </div>

          <div className="loom-embed-code-card">
            <div className="loom-embed-panel-header">
              <div className="loom-embed-tabs" role="tablist" aria-label="Code format">
                <button
                  type="button"
                  role="tab"
                  aria-selected={codeFormat === 'jsx'}
                  className={`loom-embed-tab ${codeFormat === 'jsx' ? 'loom-embed-tab--active' : ''}`.trim()}
                  onClick={() => setCodeFormat('jsx')}
                >
                  React (JSX/TSX)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={codeFormat === 'iframe'}
                  className={`loom-embed-tab ${codeFormat === 'iframe' ? 'loom-embed-tab--active' : ''}`.trim()}
                  onClick={() => setCodeFormat('iframe')}
                >
                  HTML Embed (iframe)
                </button>
              </div>

              <button
                type="button"
                className={`loom-embed-copy-btn ${copied ? 'loom-embed-copy-btn--copied' : ''}`.trim()}
                onClick={handleCopyCode}
                aria-label="Copy generated code"
              >
                {copied ? 'Copied!' : 'Copy Code'}
              </button>
            </div>

            <pre className="loom-embed-code-block">
              <code data-testid="generated-code">{generatedCode}</code>
            </pre>

            <span className="loom-embed-sr-only" role="status" aria-live="polite">
              {copyStatusMessage}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
