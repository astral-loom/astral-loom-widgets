import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LoomErrorBoundary } from '../LoomErrorBoundary';

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error('kaboom');
  return <p>all good</p>;
}

describe('LoomErrorBoundary', () => {
  beforeEach(() => {
    // React and the DOM log caught render errors; silence them to keep test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders children when nothing throws', () => {
    render(
      <LoomErrorBoundary>
        <Bomb explode={false} />
      </LoomErrorBoundary>,
    );
    expect(screen.getByText('all good')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('catches a render error, shows the themed alert card and calls onError', () => {
    const onError = vi.fn();
    render(
      <LoomErrorBoundary onError={onError} className="custom">
        <Bomb explode />
      </LoomErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('loom-error-boundary');
    expect(alert.className).toContain('custom');
    expect(alert.textContent).toContain('kaboom');
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeTruthy();
    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    expect(onError.mock.calls[0]?.[0].message).toBe('kaboom');
    expect(onError.mock.calls[0]?.[1].componentStack).toContain('Bomb');
  });

  it('recovers via Try Again once the child stops throwing', () => {
    let explode = true;
    const Child = () => <Bomb explode={explode} />;
    render(
      <LoomErrorBoundary>
        <Child />
      </LoomErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();

    explode = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByText('all good')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays in the error state when Try Again is clicked but the child still throws', () => {
    const onError = vi.fn();
    render(
      <LoomErrorBoundary onError={onError}>
        <Bomb explode />
      </LoomErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('auto-resets when resetKeys change, but not when they stay the same', () => {
    const view = render(
      <LoomErrorBoundary resetKeys={['GABC', 'testnet']}>
        <Bomb explode />
      </LoomErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();

    view.rerender(
      <LoomErrorBoundary resetKeys={['GABC', 'testnet']}>
        <Bomb explode={false} />
      </LoomErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();

    view.rerender(
      <LoomErrorBoundary resetKeys={['GABC', 'mainnet']}>
        <Bomb explode={false} />
      </LoomErrorBoundary>,
    );
    expect(screen.getByText('all good')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not swallow an error thrown in the same render that changes resetKeys', () => {
    const view = render(
      <LoomErrorBoundary resetKeys={[1]}>
        <Bomb explode={false} />
      </LoomErrorBoundary>,
    );
    view.rerender(
      <LoomErrorBoundary resetKeys={[2]}>
        <Bomb explode />
      </LoomErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('kaboom');
  });

  it('supports a custom fallback node', () => {
    render(
      <LoomErrorBoundary fallback={<p>custom node</p>}>
        <Bomb explode />
      </LoomErrorBoundary>,
    );
    expect(screen.getByText('custom node')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('supports a render-prop fallback that receives the error and reset', () => {
    let explode = true;
    const Child = () => <Bomb explode={explode} />;
    render(
      <LoomErrorBoundary
        fallback={(error, reset) => (
          <button type="button" onClick={reset}>
            Retry: {error.message}
          </button>
        )}
      >
        <Child />
      </LoomErrorBoundary>,
    );
    const retry = screen.getByRole('button', { name: 'Retry: kaboom' });
    explode = false;
    fireEvent.click(retry);
    expect(screen.getByText('all good')).toBeTruthy();
  });

  it('wraps non-Error throwables in an Error', () => {
    const onError = vi.fn();
    const Thrower = () => {
      throw 'plain string';
    };
    render(
      <LoomErrorBoundary onError={onError}>
        <Thrower />
      </LoomErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('plain string');
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});
