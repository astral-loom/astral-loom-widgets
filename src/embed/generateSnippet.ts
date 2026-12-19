import type { NetworkName } from '../network';

export type WidgetType =
  'BalanceCard' | 'TransactionHistory' | 'QRPaymentRequest' | 'AssetBadge' | 'SorobanContractUI';

export type ThemeMode = 'light' | 'dark';

export interface BalanceCardConfig {
  publicKey: string;
  network: NetworkName;
  horizonUrl: string;
  className: string;
}

export interface TransactionHistoryConfig {
  publicKey: string;
  network: NetworkName;
  horizonUrl: string;
  limit: number;
  className: string;
}

export interface QRPaymentRequestConfig {
  destination: string;
  amount: string;
  assetCode: string;
  assetIssuer: string;
  memo: string;
  size: number;
  className: string;
}

export interface AssetBadgeConfig {
  assetCode: string;
  issuer: string;
  iconUrl: string;
  size: 'sm' | 'md' | 'lg';
  className: string;
}

export interface SorobanContractUIConfig {
  contractId: string;
  network: NetworkName;
  rpcUrl: string;
  className: string;
}

export interface WidgetConfigMap {
  BalanceCard: BalanceCardConfig;
  TransactionHistory: TransactionHistoryConfig;
  QRPaymentRequest: QRPaymentRequestConfig;
  AssetBadge: AssetBadgeConfig;
  SorobanContractUI: SorobanContractUIConfig;
}

export type EmbedConfig = {
  [W in WidgetType]: {
    widget: W;
    theme: ThemeMode;
    props: WidgetConfigMap[W];
  };
}[WidgetType];

export const WIDGET_TYPES: WidgetType[] = [
  'BalanceCard',
  'TransactionHistory',
  'QRPaymentRequest',
  'AssetBadge',
  'SorobanContractUI',
];

export const DEFAULT_DEMO_PUBLIC_KEY = 'GDQSBJVACLYWVUCWIKHNEMWUOMCS5N44OBGKH4BFZKE53NDENXFAECST';
export const DEFAULT_DEMO_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
export const DEFAULT_DEMO_CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export function getDefaultWidgetProps(): WidgetConfigMap {
  return {
    BalanceCard: {
      publicKey: DEFAULT_DEMO_PUBLIC_KEY,
      network: 'testnet',
      horizonUrl: '',
      className: '',
    },
    TransactionHistory: {
      publicKey: DEFAULT_DEMO_PUBLIC_KEY,
      network: 'testnet',
      horizonUrl: '',
      limit: 5,
      className: '',
    },
    QRPaymentRequest: {
      destination: DEFAULT_DEMO_PUBLIC_KEY,
      amount: '25',
      assetCode: 'XLM',
      assetIssuer: '',
      memo: 'Astral Loom Demo',
      size: 200,
      className: '',
    },
    AssetBadge: {
      assetCode: 'USDC',
      issuer: DEFAULT_DEMO_USDC_ISSUER,
      iconUrl: '',
      size: 'md',
      className: '',
    },
    SorobanContractUI: {
      contractId: DEFAULT_DEMO_CONTRACT_ID,
      network: 'testnet',
      rpcUrl: '',
      className: '',
    },
  };
}

function escapeJsxString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '&quot;');
}

function formatPropLine(name: string, value: string | number): string {
  if (typeof value === 'number') {
    return `        ${name}={${value}}`;
  }
  return `        ${name}="${escapeJsxString(value)}"`;
}

function collectJsxPropLines(config: EmbedConfig): string[] {
  const lines: string[] = [];

  switch (config.widget) {
    case 'BalanceCard': {
      const p = config.props as BalanceCardConfig;
      lines.push(formatPropLine('publicKey', p.publicKey));
      lines.push(formatPropLine('network', p.network));
      if (p.horizonUrl.trim()) lines.push(formatPropLine('horizonUrl', p.horizonUrl.trim()));
      if (p.className.trim()) lines.push(formatPropLine('className', p.className.trim()));
      break;
    }
    case 'TransactionHistory': {
      const p = config.props as TransactionHistoryConfig;
      lines.push(formatPropLine('publicKey', p.publicKey));
      lines.push(formatPropLine('network', p.network));
      if (p.horizonUrl.trim()) lines.push(formatPropLine('horizonUrl', p.horizonUrl.trim()));
      if (Number.isFinite(p.limit) && p.limit > 0) lines.push(formatPropLine('limit', p.limit));
      if (p.className.trim()) lines.push(formatPropLine('className', p.className.trim()));
      break;
    }
    case 'QRPaymentRequest': {
      const p = config.props as QRPaymentRequestConfig;
      lines.push(formatPropLine('destination', p.destination));
      if (p.amount.trim()) lines.push(formatPropLine('amount', p.amount.trim()));
      if (p.assetCode.trim()) lines.push(formatPropLine('assetCode', p.assetCode.trim()));
      if (p.assetIssuer.trim()) lines.push(formatPropLine('assetIssuer', p.assetIssuer.trim()));
      if (p.memo.trim()) lines.push(formatPropLine('memo', p.memo.trim()));
      if (Number.isFinite(p.size) && p.size > 0) lines.push(formatPropLine('size', p.size));
      if (p.className.trim()) lines.push(formatPropLine('className', p.className.trim()));
      break;
    }
    case 'AssetBadge': {
      const p = config.props as AssetBadgeConfig;
      lines.push(formatPropLine('assetCode', p.assetCode));
      if (p.issuer.trim()) lines.push(formatPropLine('issuer', p.issuer.trim()));
      if (p.iconUrl.trim()) lines.push(formatPropLine('iconUrl', p.iconUrl.trim()));
      lines.push(formatPropLine('size', p.size));
      if (p.className.trim()) lines.push(formatPropLine('className', p.className.trim()));
      break;
    }
    case 'SorobanContractUI': {
      const p = config.props as SorobanContractUIConfig;
      lines.push(formatPropLine('contractId', p.contractId));
      lines.push(formatPropLine('network', p.network));
      if (p.rpcUrl.trim()) lines.push(formatPropLine('rpcUrl', p.rpcUrl.trim()));
      if (p.className.trim()) lines.push(formatPropLine('className', p.className.trim()));
      break;
    }
  }

  return lines;
}

/**
 * Generates a ready-to-paste React JSX/TSX snippet reflecting current widget props,
 * network selection, and light/dark theme wrapper.
 */
export function generateJsxSnippet(config: EmbedConfig): string {
  const propLines = collectJsxPropLines(config);
  const componentBlock =
    propLines.length > 0
      ? `      <${config.widget}\n${propLines.join('\n')}\n      />`
      : `      <${config.widget} />`;

  return [
    `import 'astral-loom-widgets/styles.css';`,
    `import { ${config.widget} } from 'astral-loom-widgets';`,
    ``,
    `export function EmbeddedWidget() {`,
    `  return (`,
    `    <div data-loom-theme="${config.theme}">`,
    componentBlock,
    `    </div>`,
    `  );`,
    `}`,
  ].join('\n');
}

/**
 * Builds query string parameters representing an embed configuration for iframe hosting.
 */
export function buildEmbedSearchParams(config: EmbedConfig): string {
  const params = new URLSearchParams();
  params.set('embed', '1');
  params.set('widget', config.widget);
  params.set('theme', config.theme);

  const propsRecord = config.props as unknown as Record<string, string | number>;
  for (const [key, value] of Object.entries(propsRecord)) {
    const strVal = String(value).trim();
    if (strVal !== '') {
      params.set(key, strVal);
    }
  }

  return params.toString();
}

/**
 * Parses URL search parameters back into an EmbedConfig when running in iframe embed mode.
 */
export function parseEmbedSearchParams(search: string): EmbedConfig | null {
  const params = new URLSearchParams(search);
  if (params.get('embed') !== '1') {
    return null;
  }

  const rawWidget = params.get('widget');
  if (!rawWidget || !WIDGET_TYPES.includes(rawWidget as WidgetType)) {
    return null;
  }
  const widget = rawWidget as WidgetType;
  const theme: ThemeMode = params.get('theme') === 'light' ? 'light' : 'dark';
  const defaults = getDefaultWidgetProps();

  const parseNetwork = (val: string | null, fallback: NetworkName): NetworkName => {
    if (val === 'testnet' || val === 'mainnet' || val === 'futurenet') {
      return val;
    }
    return fallback;
  };

  switch (widget) {
    case 'BalanceCard':
      return {
        widget,
        theme,
        props: {
          publicKey: params.get('publicKey') ?? defaults.BalanceCard.publicKey,
          network: parseNetwork(params.get('network'), defaults.BalanceCard.network),
          horizonUrl: params.get('horizonUrl') ?? '',
          className: params.get('className') ?? '',
        },
      };
    case 'TransactionHistory': {
      const parsedLimit = Number(params.get('limit'));
      return {
        widget,
        theme,
        props: {
          publicKey: params.get('publicKey') ?? defaults.TransactionHistory.publicKey,
          network: parseNetwork(params.get('network'), defaults.TransactionHistory.network),
          horizonUrl: params.get('horizonUrl') ?? '',
          limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 5,
          className: params.get('className') ?? '',
        },
      };
    }
    case 'QRPaymentRequest': {
      const parsedSize = Number(params.get('size'));
      return {
        widget,
        theme,
        props: {
          destination: params.get('destination') ?? defaults.QRPaymentRequest.destination,
          amount: params.get('amount') ?? '',
          assetCode: params.get('assetCode') ?? 'XLM',
          assetIssuer: params.get('assetIssuer') ?? '',
          memo: params.get('memo') ?? '',
          size: Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 200,
          className: params.get('className') ?? '',
        },
      };
    }
    case 'AssetBadge': {
      const rawSize = params.get('size');
      const size: 'sm' | 'md' | 'lg' =
        rawSize === 'sm' || rawSize === 'md' || rawSize === 'lg' ? rawSize : 'md';
      return {
        widget,
        theme,
        props: {
          assetCode: params.get('assetCode') ?? defaults.AssetBadge.assetCode,
          issuer: params.get('issuer') ?? '',
          iconUrl: params.get('iconUrl') ?? '',
          size,
          className: params.get('className') ?? '',
        },
      };
    }
    case 'SorobanContractUI':
      return {
        widget,
        theme,
        props: {
          contractId: params.get('contractId') ?? defaults.SorobanContractUI.contractId,
          network: parseNetwork(params.get('network'), defaults.SorobanContractUI.network),
          rpcUrl: params.get('rpcUrl') ?? '',
          className: params.get('className') ?? '',
        },
      };
  }
}

export const DEFAULT_EMBED_BASE_URL = 'https://astral-loom-widgets.vercel.app';

/**
 * Validates that a base URL uses http(s) and returns its normalized origin.
 */
export function sanitizeEmbedBaseUrl(rawUrl?: string): string {
  if (!rawUrl) return DEFAULT_EMBED_BASE_URL;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fall back to default origin if invalid
  }
  return DEFAULT_EMBED_BASE_URL;
}

/**
 * Generates a standalone HTML iframe embed snippet for host sites.
 */
export function generateIframeSnippet(
  config: EmbedConfig,
  embedBaseUrl = DEFAULT_EMBED_BASE_URL,
): string {
  const normalizedBase = sanitizeEmbedBaseUrl(embedBaseUrl);
  const query = buildEmbedSearchParams(config);
  const src = `${normalizedBase}/?${query}`;
  const height =
    config.widget === 'AssetBadge' ? 96 : config.widget === 'TransactionHistory' ? 460 : 380;

  return [
    `<iframe`,
    `  src="${src}"`,
    `  title="Astral Loom ${config.widget} Widget"`,
    `  width="100%"`,
    `  height="${height}"`,
    `  style="border: 0; border-radius: 10px; overflow: hidden;"`,
    `  loading="lazy"`,
    `  sandbox="allow-scripts"`,
    `></iframe>`,
  ].join('\n');
}
