const { existsSync, readFileSync } =
  require('node:fs') as typeof import('node:fs');
const { resolve } = require('node:path') as typeof import('node:path');
const { gzipSync } = require('node:zlib') as typeof import('node:zlib');

interface ArtifactBudget {
  readonly file: string;
  readonly maxGzipBytes: number;
  readonly kind: 'esm' | 'cjs' | 'css';
}

interface ExternalCheck {
  readonly pkg: string;
  readonly requiredInBundle: boolean;
  readonly bundledPatterns: readonly RegExp[];
}

const ARTIFACT_BUDGETS: readonly ArtifactBudget[] = [
  { file: 'dist/index.mjs', maxGzipBytes: 25 * 1024, kind: 'esm' },
  { file: 'dist/index.js', maxGzipBytes: 25 * 1024, kind: 'cjs' },
  { file: 'dist/index.css', maxGzipBytes: 10 * 1024, kind: 'css' },
];

const EXTERNAL_CHECKS: readonly ExternalCheck[] = [
  {
    pkg: 'react',
    requiredInBundle: true,
    bundledPatterns: [
      /node_modules\/react\//,
      /react\.(?:production(?:\.min)?|development)\.js/,
      /__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED/,
    ],
  },
  {
    pkg: 'react-dom',
    requiredInBundle: false,
    bundledPatterns: [
      /node_modules\/react-dom\//,
      /react-dom\.(?:production(?:\.min)?|development)\.js/,
      /__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED/,
    ],
  },
  {
    pkg: '@stellar/stellar-sdk',
    requiredInBundle: true,
    bundledPatterns: [
      /node_modules\/@stellar\/stellar-sdk\//,
      /node_modules\/@stellar\/stellar-base\//,
    ],
  },
];

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExternalReference(
  content: string,
  pkg: string,
  kind: 'esm' | 'cjs',
): boolean {
  const escaped = escapeRegExp(pkg);
  if (kind === 'esm') {
    return new RegExp(`from\\s+["']${escaped}(?:/[^"']*)?["']`).test(content);
  }
  return new RegExp(`require\\(["']${escaped}(?:/[^"']*)?["']\\)`).test(
    content,
  );
}

function main(): void {
  const rootDir = process.cwd();
  const failures: string[] = [];
  const rows: {
    Artifact: string;
    Raw: string;
    Gzip: string;
    Budget: string;
    Status: string;
  }[] = [];

  for (const artifact of ARTIFACT_BUDGETS) {
    const fullPath = resolve(rootDir, artifact.file);
    if (!existsSync(fullPath)) {
      failures.push(
        `Missing build artifact: ${artifact.file} (run "npm run build" first)`,
      );
      rows.push({
        Artifact: artifact.file,
        Raw: 'MISSING',
        Gzip: 'MISSING',
        Budget: formatKb(artifact.maxGzipBytes),
        Status: 'FAIL',
      });
      continue;
    }

    const buffer = readFileSync(fullPath);
    const rawBytes = buffer.byteLength;
    const gzipBytes = gzipSync(buffer, { level: 9 }).byteLength;
    const withinBudget = gzipBytes <= artifact.maxGzipBytes;

    if (!withinBudget) {
      failures.push(
        `${artifact.file} gzipped size (${formatKb(gzipBytes)}) exceeds budget (${formatKb(artifact.maxGzipBytes)})`,
      );
    }

    rows.push({
      Artifact: artifact.file,
      Raw: formatKb(rawBytes),
      Gzip: formatKb(gzipBytes),
      Budget: formatKb(artifact.maxGzipBytes),
      Status: withinBudget ? 'OK' : 'FAIL',
    });

    if (artifact.kind === 'esm' || artifact.kind === 'cjs') {
      const content = buffer.toString('utf8');
      for (const check of EXTERNAL_CHECKS) {
        const matchedPattern = check.bundledPatterns.find((pattern) =>
          pattern.test(content),
        );
        if (matchedPattern) {
          failures.push(
            `${artifact.file} appears to bundle peer dependency "${check.pkg}" (matched ${matchedPattern})`,
          );
        }

        if (
          check.requiredInBundle &&
          !hasExternalReference(content, check.pkg, artifact.kind)
        ) {
          failures.push(
            `${artifact.file} does not contain an external ${artifact.kind === 'esm' ? 'import' : 'require'} for peer dependency "${check.pkg}"`,
          );
        }
      }
    }
  }

  console.table(rows);

  if (failures.length > 0) {
    console.error('\nBundle size / externalization check failed:');
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }

  console.log(
    'Bundle size budgets and peer dependency externalization checks passed.',
  );
}

main();
