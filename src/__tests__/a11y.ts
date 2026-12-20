import axe from 'axe-core';
import { expect } from 'vitest';

const DEFAULT_AXE_OPTIONS: axe.RunOptions = {
  runOnly: {
    type: 'tag',
    values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
  },
};

/**
 * Runs an axe-core WCAG 2.2 AA accessibility audit against the given DOM container
 * and asserts that zero violations are reported.
 */
export async function expectAccessible(
  container: Element,
  options?: axe.RunOptions,
): Promise<void> {
  const results = await axe.run(container, {
    ...DEFAULT_AXE_OPTIONS,
    ...options,
  });

  const formattedViolations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? 'unknown'}): ${violation.help}\n` +
      violation.nodes
        .map((node) => `  - ${node.html}\n    ${node.failureSummary ?? ''}`)
        .join('\n'),
  );

  expect(formattedViolations, formattedViolations.join('\n\n')).toEqual([]);
}
