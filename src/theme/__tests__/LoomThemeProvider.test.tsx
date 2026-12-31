import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { LOOM_RUNTIME_THEME_TOKENS, LoomThemeProvider, useLoomTheme } from '../LoomThemeProvider';
import type { LoomThemeContextValue } from '../LoomThemeProvider';
import { LOOM_THEME_TOKEN_MANIFEST } from '../tokens';

function ThemeProbe(): React.JSX.Element {
  const { theme, resolvedTheme, density } = useLoomTheme();
  return (
    <span data-testid="probe">
      {theme}|{resolvedTheme}|{density}
    </span>
  );
}

interface FakeMediaQuery {
  matches: boolean;
  listeners: Array<(event: { matches: boolean }) => void>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  setMatches: (matches: boolean) => void;
}

function stubMatchMedia(initialMatches: boolean): FakeMediaQuery {
  const query: FakeMediaQuery = {
    matches: initialMatches,
    listeners: [],
    addEventListener: vi.fn((_type: string, listener: (e: { matches: boolean }) => void) => {
      query.listeners.push(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: (e: { matches: boolean }) => void) => {
      query.listeners = query.listeners.filter((l) => l !== listener);
    }),
    setMatches: (matches: boolean) => {
      query.matches = matches;
      for (const listener of [...query.listeners]) listener({ matches });
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((queryString: string) => {
      expect(queryString).toBe('(prefers-color-scheme: dark)');
      return query;
    }),
  });
  return query;
}

describe('LoomThemeProvider', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    stubMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    vi.restoreAllMocks();
  });

  it('applies data-loom-theme and data-loom-density to the wrapper', () => {
    render(
      <LoomThemeProvider theme="dark" density="compact" className="host-shell">
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    const wrapper = screen.getByTestId('probe').parentElement;
    expect(wrapper?.getAttribute('data-loom-theme')).toBe('dark');
    expect(wrapper?.getAttribute('data-loom-density')).toBe('compact');
    expect(wrapper?.className).toBe('host-shell');
    expect(screen.getByTestId('probe').textContent).toBe('dark|dark|compact');
  });

  it('defaults to the light theme in comfortable density', () => {
    render(
      <LoomThemeProvider>
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(screen.getByTestId('probe').parentElement?.getAttribute('data-loom-theme')).toBe(
      'light',
    );
    expect(screen.getByTestId('probe').textContent).toBe('light|light|comfortable');
  });

  it('supports the high-contrast preset via theme="high-contrast"', () => {
    render(
      <LoomThemeProvider theme="high-contrast">
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(screen.getByTestId('probe').parentElement?.getAttribute('data-loom-theme')).toBe(
      'high-contrast',
    );
  });

  it('applies sanitized --loom-* overrides scoped to the wrapper', () => {
    render(
      <LoomThemeProvider
        theme="light"
        tokens={{
          '--loom-accent': '#ff0066',
          '--loom-warning': '#92400e',
          '--loom-bg': '  #101010  ',
          '--loom-radius': 'red; } body { display: none',
        }}
      >
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    const wrapper = screen.getByTestId('probe').parentElement;
    expect(wrapper?.style.getPropertyValue('--loom-accent')).toBe('#ff0066');
    expect(wrapper?.style.getPropertyValue('--loom-warning')).toBe('#92400e');
    expect(wrapper?.style.getPropertyValue('--loom-bg')).toBe('#101010');
    expect(wrapper?.style.getPropertyValue('--loom-radius')).toBe('');
  });

  it('removes token overrides on unmount and when they change', () => {
    const view = render(
      <LoomThemeProvider tokens={{ '--loom-accent': '#ff0066' }}>
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    const wrapper = screen.getByTestId('probe').parentElement;
    expect(wrapper?.style.getPropertyValue('--loom-accent')).toBe('#ff0066');

    view.rerender(
      <LoomThemeProvider tokens={{ '--loom-accent': '#00cc66' }}>
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(wrapper?.style.getPropertyValue('--loom-accent')).toBe('#00cc66');

    view.rerender(
      <LoomThemeProvider tokens={{}}>
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(wrapper?.style.getPropertyValue('--loom-accent')).toBe('');

    view.unmount();
    expect(wrapper?.style.getPropertyValue('--loom-accent')).toBe('');
  });

  it('reacts live to system color-scheme changes and cleans up listeners', () => {
    const query = stubMatchMedia(false);
    const view = render(
      <LoomThemeProvider theme="system">
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(screen.getByTestId('probe').textContent).toBe('system|light|comfortable');
    expect(query.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));

    act(() => {
      query.setMatches(true);
    });
    expect(screen.getByTestId('probe').textContent).toBe('system|dark|comfortable');

    act(() => {
      query.setMatches(false);
    });
    expect(screen.getByTestId('probe').textContent).toBe('system|light|comfortable');

    view.unmount();
    expect(query.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(query.listeners).toEqual([]);
  });

  it('does not subscribe to matchMedia outside system mode', () => {
    const query = stubMatchMedia(true);
    render(
      <LoomThemeProvider theme="dark">
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(query.addEventListener).not.toHaveBeenCalled();
    expect(screen.getByTestId('probe').textContent).toBe('dark|dark|comfortable');
  });

  it('is safe when window.matchMedia is undefined (SSR fallback to light)', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    render(
      <LoomThemeProvider theme="system">
        <ThemeProbe />
      </LoomThemeProvider>,
    );
    expect(screen.getByTestId('probe').textContent).toBe('system|light|comfortable');
  });

  it('exposes the complete runtime token list', () => {
    expect([...LOOM_RUNTIME_THEME_TOKENS].sort()).toEqual([...LOOM_THEME_TOKEN_MANIFEST].sort());
  });

  it('provides sensible defaults without a provider', () => {
    render(<ThemeProbe />);
    expect(screen.getByTestId('probe').textContent).toBe('light|light|comfortable');
  });
});

describe('useLoomTheme typing', () => {
  it('exposes applied tokens through context', () => {
    let captured: LoomThemeContextValue | undefined;
    function Capture(): React.JSX.Element {
      captured = useLoomTheme();
      return <span data-testid="capture" />;
    }
    render(
      <LoomThemeProvider theme="dark" tokens={{ '--loom-info': '#93c5fd' }}>
        <Capture />
      </LoomThemeProvider>,
    );
    expect(captured?.tokens['--loom-info']).toBe('#93c5fd');
    expect(captured?.resolvedTheme).toBe('dark');
  });
});
