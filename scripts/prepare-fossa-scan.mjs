#!/usr/bin/env bun
/**
 * Stages a clean, fast FOSSA scan directory containing only shipped Classifyre
 * product dependency manifests:
 *   - JS/TS monorepo lockfile (`bun.lock`) with non-shipped workspaces
 *     (`apps/studio`, `apps/e2e`) stripped from the scan copy so source-available
 *     video-tooling packages (Remotion) and E2E-only packages are excluded.
 *   - Python CLI shipped dependencies exported from `apps/cli/uv.lock` across
 *     all runtime connector/detector dependency groups (excluding `dev` and
 *     `interactive`).
 *   - Python schemas lockfile (`packages/schemas/uv.lock`).
 *   - Go Caddy module (`docker/caddy/go.mod`, `go.sum`).
 *
 * The staging directory lives inside the repository checkout (`.fossa-scan` by
 * default, gitignored) so `fossa-cli` still auto-detects the Git remote
 * (`git+github.com/classifyre/classifyre`), branch, and commit SHA without
 * walking `node_modules/`, `.next/`, `.venv/`, or Docusaurus `build/` folders.
 *
 * Usage: bun scripts/prepare-fossa-scan.mjs [output-dir]
 */

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const EXCLUDED_WORKSPACES = new Set(['apps/studio', 'apps/e2e']);
const EXCLUDED_PYTHON_GROUPS = ['dev', 'interactive'];

const repoRoot = resolve(import.meta.dir, '..');
const outDir = resolve(repoRoot, process.argv[2] ?? '.fossa-scan');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 1. Copy root package.json and filter non-shipped workspaces out of bun.lock
cpSync(resolve(repoRoot, 'package.json'), resolve(outDir, 'package.json'));

const rawLock = await Bun.file(resolve(repoRoot, 'bun.lock')).text();
const parsedLock = Bun.JSONC.parse(rawLock);
if (parsedLock?.workspaces && typeof parsedLock.workspaces === 'object') {
  for (const ws of EXCLUDED_WORKSPACES) {
    delete parsedLock.workspaces[ws];
  }
}
writeFileSync(resolve(outDir, 'bun.lock'), `${JSON.stringify(parsedLock, null, 2)}\n`);

// 2. Export all shipped Python CLI connector/detector dependency groups from uv.lock
const cliOutDir = resolve(outDir, 'apps/cli');
mkdirSync(cliOutDir, { recursive: true });

const uvArgs = [
  'export',
  '--frozen',
  '--no-hashes',
  '--no-header',
  '--no-annotate',
  '--all-groups',
  ...EXCLUDED_PYTHON_GROUPS.flatMap((g) => ['--no-group', g]),
  '--no-emit-project',
  '--no-emit-workspace',
];

const uvExport = spawnSync('uv', uvArgs, {
  cwd: resolve(repoRoot, 'apps/cli'),
  encoding: 'utf8',
});

if (uvExport.status !== 0) {
  console.error('Failed to export Python CLI dependencies via `uv export`:');
  console.error(uvExport.stderr || uvExport.stdout);
  process.exit(uvExport.status ?? 1);
}

// Drop local editable workspace entries (`-e ../../packages/schemas`) since
// packages/schemas is scanned separately via its own uv.lock.
const filteredReqs = uvExport.stdout
  .split('\n')
  .filter((line) => {
    const trimmed = line.trim();
    return trimmed.length > 0 && !trimmed.startsWith('-e ');
  })
  .join('\n');

writeFileSync(resolve(cliOutDir, 'requirements.txt'), `${filteredReqs}\n`);

// 3. Copy packages/schemas uv lockfile
const schemasOutDir = resolve(outDir, 'packages/schemas');
mkdirSync(schemasOutDir, { recursive: true });
cpSync(resolve(repoRoot, 'packages/schemas/pyproject.toml'), resolve(schemasOutDir, 'pyproject.toml'));
cpSync(resolve(repoRoot, 'packages/schemas/uv.lock'), resolve(schemasOutDir, 'uv.lock'));

// 4. Copy Go Caddy module manifests
const caddyOutDir = resolve(outDir, 'docker/caddy');
mkdirSync(caddyOutDir, { recursive: true });
cpSync(resolve(repoRoot, 'docker/caddy/go.mod'), resolve(caddyOutDir, 'go.mod'));
cpSync(resolve(repoRoot, 'docker/caddy/go.sum'), resolve(caddyOutDir, 'go.sum'));

console.log(`Staged FOSSA scan manifests in ${outDir}`);
