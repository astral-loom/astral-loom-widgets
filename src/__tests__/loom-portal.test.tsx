import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoomPortal, LoomPortalProvider, useLoomPortalContainer } from '../components/LoomPortal';

const themeCss = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');

describe('theme.css shadow DOM selectors', () => {
  it('defines light tokens on :root and :host', () => {
    expect(themeCss).toMatch(/:root,\s*:host\s*\{[^}]*--loom-bg:/);
    expect(themeCss).toMatch(/:root,\s*:host\s*\{[^}]*--loom-accent:/);
  });

  it('defines dark tokens for [data-loom-theme] and :host([data-loom-theme])', () => {
    expect(themeCss).toMatch(
      /\[data-loom-theme='dark'\],\s*:host\(\[data-loom-theme='dark'\]\)\s*\{[^}]*--loom-bg:/,
    );
  });
});

describe('LoomPortal', () => {
  it('renders into document.body by default (no provider)', () => {
    render(
      <LoomPortal>
        <div role="dialog" aria-label="Default modal">
          Hello
        </div>
      </LoomPortal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Default modal' });
    expect(document.body.contains(dialog)).toBe(true);
  });

  it('renders inside a custom HTMLElement container from the provider', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    render(
      <LoomPortalProvider container={container}>
        <LoomPortal>
          <div role="dialog" aria-label="Custom modal">
            Hello
          </div>
        </LoomPortal>
      </LoomPortalProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Custom modal' });
    expect(container.contains(dialog)).toBe(true);
    container.remove();
  });

  it('renders inside a ShadowRoot container so scoped styles apply', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadowRoot = host.attachShadow({ mode: 'open' });
    render(
      <LoomPortalProvider container={shadowRoot}>
        <LoomPortal>
          <div role="dialog" aria-label="Shadow modal">
            Hello
          </div>
        </LoomPortal>
      </LoomPortalProvider>,
    );
    const dialog = shadowRoot.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-label')).toBe('Shadow modal');
    expect(document.body.querySelector('[aria-label="Shadow modal"]')).toBeNull();
    host.remove();
  });

  it('per-portal container overrides the provider container', () => {
    const providerContainer = document.createElement('div');
    const overrideContainer = document.createElement('div');
    document.body.append(providerContainer, overrideContainer);
    render(
      <LoomPortalProvider container={providerContainer}>
        <LoomPortal container={overrideContainer}>
          <div role="status">Toast</div>
        </LoomPortal>
      </LoomPortalProvider>,
    );
    expect(overrideContainer.querySelector('[role="status"]')).not.toBeNull();
    expect(providerContainer.querySelector('[role="status"]')).toBeNull();
    providerContainer.remove();
    overrideContainer.remove();
  });

  it('useLoomPortalContainer returns null without a provider', () => {
    function Probe() {
      const container = useLoomPortalContainer();
      return <span>{container === null ? 'default' : 'custom'}</span>;
    }
    render(<Probe />);
    expect(screen.getByText('default')).toBeTruthy();
  });
});
