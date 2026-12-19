import { afterEach, beforeEach } from 'vitest';

/**
 * Suite-wide guard: fail any test that makes React log an `act(...)` or
 * unmounted-component warning. These warnings usually mean a timer, promise or
 * stream outlived the component that started it, so they are treated as
 * regressions instead of noise.
 */
const REACT_LIFECYCLE_WARNING = /\bact\(|unmounted component/i;

const originalConsoleError = console.error;
let lifecycleWarnings: string[] = [];

console.error = (...args: unknown[]) => {
  const message = args.map((arg) => String(arg)).join(' ');
  if (REACT_LIFECYCLE_WARNING.test(message)) {
    lifecycleWarnings.push(message);
  }
  originalConsoleError(...args);
};

beforeEach(() => {
  lifecycleWarnings = [];
});

afterEach(() => {
  if (lifecycleWarnings.length > 0) {
    const warnings = lifecycleWarnings;
    lifecycleWarnings = [];
    throw new Error(
      `React logged ${warnings.length} lifecycle warning(s) during this test:\n${warnings.join('\n')}`,
    );
  }
});
