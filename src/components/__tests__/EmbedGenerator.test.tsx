import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EmbedGenerator } from '../EmbedGenerator';
import {
  DEFAULT_DEMO_CONTRACT_ID,
  DEFAULT_DEMO_PUBLIC_KEY,
  DEFAULT_DEMO_USDC_ISSUER,
  buildEmbedSearchParams,
  generateIframeSnippet,
  generateJsxSnippet,
  parseEmbedSearchParams,
} from '../../embed/generateSnippet';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('generateJsxSnippet', () => {
  it('generates accurate JSX for BalanceCard with network and dark theme', () => {
    const code = generateJsxSnippet({
      widget: 'BalanceCard',
      theme: 'dark',
      props: {
        publicKey: DEFAULT_DEMO_PUBLIC_KEY,
        network: 'mainnet',
        horizonUrl: 'https://horizon.stellar.org',
        className: 'custom-balance',
      },
    });

    expect(code).toContain("import 'astral-loom-widgets/styles.css';");
    expect(code).toContain("import { BalanceCard } from 'astral-loom-widgets';");
    expect(code).toContain('<div data-loom-theme="dark">');
    expect(code).toContain(`publicKey="${DEFAULT_DEMO_PUBLIC_KEY}"`);
    expect(code).toContain('network="mainnet"');
    expect(code).toContain('horizonUrl="https://horizon.stellar.org"');
    expect(code).toContain('className="custom-balance"');
  });

  it('generates accurate JSX for TransactionHistory with numeric limit and light theme', () => {
    const code = generateJsxSnippet({
      widget: 'TransactionHistory',
      theme: 'light',
      props: {
        publicKey: DEFAULT_DEMO_PUBLIC_KEY,
        network: 'futurenet',
        horizonUrl: '',
        limit: 12,
        className: '',
      },
    });

    expect(code).toContain("import { TransactionHistory } from 'astral-loom-widgets';");
    expect(code).toContain('<div data-loom-theme="light">');
    expect(code).toContain('network="futurenet"');
    expect(code).toContain('limit={12}');
    expect(code).not.toContain('horizonUrl=');
    expect(code).not.toContain('className=');
  });

  it('generates accurate JSX for QRPaymentRequest with optional props', () => {
    const code = generateJsxSnippet({
      widget: 'QRPaymentRequest',
      theme: 'dark',
      props: {
        destination: DEFAULT_DEMO_PUBLIC_KEY,
        amount: '42.5',
        assetCode: 'USDC',
        assetIssuer: DEFAULT_DEMO_USDC_ISSUER,
        memo: 'Invoice 101',
        size: 240,
        className: '',
      },
    });

    expect(code).toContain("import { QRPaymentRequest } from 'astral-loom-widgets';");
    expect(code).toContain(`destination="${DEFAULT_DEMO_PUBLIC_KEY}"`);
    expect(code).toContain('amount="42.5"');
    expect(code).toContain('assetCode="USDC"');
    expect(code).toContain(`assetIssuer="${DEFAULT_DEMO_USDC_ISSUER}"`);
    expect(code).toContain('memo="Invoice 101"');
    expect(code).toContain('size={240}');
  });

  it('generates accurate JSX for AssetBadge', () => {
    const code = generateJsxSnippet({
      widget: 'AssetBadge',
      theme: 'light',
      props: {
        assetCode: 'USDC',
        issuer: DEFAULT_DEMO_USDC_ISSUER,
        iconUrl: '',
        size: 'lg',
        className: '',
      },
    });

    expect(code).toContain("import { AssetBadge } from 'astral-loom-widgets';");
    expect(code).toContain('assetCode="USDC"');
    expect(code).toContain(`issuer="${DEFAULT_DEMO_USDC_ISSUER}"`);
    expect(code).toContain('size="lg"');
    expect(code).not.toContain('iconUrl=');
  });

  it('generates accurate JSX for SorobanContractUI', () => {
    const code = generateJsxSnippet({
      widget: 'SorobanContractUI',
      theme: 'dark',
      props: {
        contractId: DEFAULT_DEMO_CONTRACT_ID,
        network: 'testnet',
        rpcUrl: 'https://soroban-testnet.stellar.org',
        className: '',
      },
    });

    expect(code).toContain("import { SorobanContractUI } from 'astral-loom-widgets';");
    expect(code).toContain(`contractId="${DEFAULT_DEMO_CONTRACT_ID}"`);
    expect(code).toContain('network="testnet"');
    expect(code).toContain('rpcUrl="https://soroban-testnet.stellar.org"');
  });
});

describe('iframe embed helpers', () => {
  it('generates standalone iframe HTML and round-trips query params', () => {
    const config = {
      widget: 'AssetBadge' as const,
      theme: 'dark' as const,
      props: {
        assetCode: 'XLM',
        issuer: '',
        iconUrl: '',
        size: 'sm' as const,
        className: '',
      },
    };

    const html = generateIframeSnippet(config, 'https://demo.example.com');
    expect(html).toContain('<iframe');
    expect(html).toContain('src="https://demo.example.com/?');
    expect(html).toContain('widget=AssetBadge');
    expect(html).toContain('theme=dark');
    expect(html).toContain('sandbox="allow-scripts allow-same-origin"');

    const query = buildEmbedSearchParams(config);
    const parsed = parseEmbedSearchParams(`?${query}`);
    expect(parsed).toEqual(config);
  });

  it('returns null when embed flag is missing', () => {
    expect(parseEmbedSearchParams('?widget=AssetBadge')).toBeNull();
  });
});

describe('EmbedGenerator component', () => {
  it('updates live preview and generated JSX snippet instantaneously when props and theme change', () => {
    render(<EmbedGenerator initialWidget="AssetBadge" initialTheme="light" />);

    const codeEl = screen.getByTestId('generated-code');
    expect(codeEl.textContent).toContain('<div data-loom-theme="light">');
    expect(codeEl.textContent).toContain('assetCode="USDC"');

    fireEvent.change(screen.getByLabelText('assetCode'), { target: { value: 'AQUA' } });
    fireEvent.change(screen.getByLabelText('theme'), { target: { value: 'dark' } });

    expect(codeEl.textContent).toContain('<div data-loom-theme="dark">');
    expect(codeEl.textContent).toContain('assetCode="AQUA"');
    expect(screen.getByText('AQUA')).toBeTruthy();
  });

  it('switches to Iframe Sandbox preview and HTML Embed code tab', () => {
    render(
      <EmbedGenerator
        initialWidget="QRPaymentRequest"
        initialTheme="dark"
        embedBaseUrl="https://widgets.example.com"
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Iframe Sandbox' }));
    const iframe = screen.getByTitle('Live Iframe Sandbox for QRPaymentRequest');
    expect(iframe.getAttribute('src')).toContain('https://widgets.example.com/?');
    expect(iframe.getAttribute('src')).toContain('widget=QRPaymentRequest');

    fireEvent.click(screen.getByRole('tab', { name: 'HTML Embed (iframe)' }));
    const codeEl = screen.getByTestId('generated-code');
    expect(codeEl.textContent).toContain('<iframe');
    expect(codeEl.textContent).toContain('https://widgets.example.com/?');
  });

  it('copies generated code on click and announces accessible status', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<EmbedGenerator initialWidget="AssetBadge" initialTheme="dark" />);

    const copyBtn = screen.getByRole('button', { name: 'Copy generated code' });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(copyBtn.textContent).toBe('Copied!');
      expect(screen.getByRole('status').textContent).toContain('copied to clipboard');
    });
  });
});
