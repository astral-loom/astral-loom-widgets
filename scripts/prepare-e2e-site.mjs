import { cpSync, existsSync, lstatSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// The site normally consumes the released package. Smoke-test this checkout's
// build without changing the site's production dependency or lockfile.
const root = fileURLToPath(new URL('../', import.meta.url));
const installed = join(root, 'site/node_modules/astral-loom-widgets');
const dist = join(root, 'dist');

if (!existsSync(join(dist, 'index.d.ts'))) {
  throw new Error('Build the root library before preparing the E2E site dependency.');
}
if (!existsSync(installed) || lstatSync(installed).isSymbolicLink()) {
  throw new Error('Run npm ci --prefix site before preparing the E2E site dependency.');
}

rmSync(join(installed, 'dist'), { recursive: true, force: true });
cpSync(dist, join(installed, 'dist'), { recursive: true });
cpSync(join(root, 'package.json'), join(installed, 'package.json'));
