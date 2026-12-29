#!/usr/bin/env bun
/**
 * Stages a clean, fast FOSSA scan directory containing only shipped Classifyre
 * product runtime dependency manifests:
 *   - JS/TS monorepo lockfile (`bun.lock`) scoped to shipped runtime workspaces
 *     with `devDependencies` stripped (matching `Dockerfile --production`), so
 *     non-shipped workspaces (`apps/studio` / Remotion, `apps/e2e`,
 *     `apps/marketing`, `apps/documentation`, `packages/devops`, lint/tsconfig
 *     packages) and build/test dev tools are excluded.
 *   - Python CLI shipped dependencies exported from `apps/cli/uv.lock` across
 *     all runtime connector/detector dependency groups (excluding `dev` and
 *     `interactive`). Direct-URL mirror wheels (`en-core-web-sm` from Hugging
 *     Face, MIT-licensed Explosion spaCy model) are declared explicitly in
 *     `fossa-deps.yml` so FOSSA does not flag them as unknown dependencies.
 *   - Python schemas lockfile (`packages/schemas/uv.lock`).
 *   - Go Caddy module (`docker/caddy/go.mod`, `go.sum`).
 *
 * The staging directory lives inside the repository checkout (`.fossa-scan` by
 * default, gitignored) so `fossa-cli` still auto-detects the Git remote,
 * branch, and commit SHA without walking `node_modules/`, `.next/`, `.venv/`,
 * or Docusaurus `build/` folders.
 *
 * Usage: bun scripts/prepare-fossa-scan.mjs [output-dir]
 */

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const EXCLUDED_WORKSPACES = new Set([
  '',
  'apps/studio',
  'apps/e2e',
  'apps/marketing',
  'apps/documentation',
  'packages/devops',
  'packages/eslint-config',
  'packages/typescript-config',
]);
const EXCLUDED_PYTHON_GROUPS = ['dev', 'interactive'];

const repoRoot = resolve(import.meta.dir, '..');
const outDir = resolve(repoRoot, process.argv[2] ?? '.fossa-scan');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 1. Copy root package.json (without devDependencies) and filter bun.lock to
//    shipped runtime workspaces and runtime dependencies only.
const rootPkg = JSON.parse(await Bun.file(resolve(repoRoot, 'package.json')).text());
delete rootPkg.devDependencies;
writeFileSync(resolve(outDir, 'package.json'), `${JSON.stringify(rootPkg, null, 2)}\n`);

const rawLock = await Bun.file(resolve(repoRoot, 'bun.lock')).text();
const parsedLock = Bun.JSONC.parse(rawLock);
if (parsedLock?.workspaces && typeof parsedLock.workspaces === 'object') {
  for (const ws of Object.keys(parsedLock.workspaces)) {
    if (EXCLUDED_WORKSPACES.has(ws)) {
      delete parsedLock.workspaces[ws];
    } else if (parsedLock.workspaces[ws] && typeof parsedLock.workspaces[ws] === 'object') {
      delete parsedLock.workspaces[ws].devDependencies;
    }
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

// Drop local editable workspace entries (`-e ../../packages/schemas`, scanned
// via packages/schemas/uv.lock) and direct-URL wheel `en-core-web-sm` (declared
// explicitly in fossa-deps.yml below with its MIT license so FOSSA resolves it).
let enCoreWebSmVersion = '3.8.0';
const filteredReqs = uvExport.stdout
  .split('\n')
  .filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('-e ')) return false;
    if (trimmed.startsWith('en-core-web-sm @')) {
      const m = trimmed.match(/en_core_web_sm-([0-9]+\.[0-9]+\.[0-9]+)/);
      if (m?.[1]) enCoreWebSmVersion = m[1];
      return false;
    }
    return true;
  })
  .join('\n');

writeFileSync(resolve(cliOutDir, 'requirements.txt'), `${filteredReqs}\n`);

// Declare Explosion's mirrored spaCy English model wheel explicitly as MIT
// (https://github.com/explosion/spacy-models/releases/tag/en_core_web_sm-3.8.0)
const fossaDepsYml = `# Explicitly declared direct-URL dependencies that FOSSA cannot resolve from PyPI.
custom-dependencies:
  - name: en-core-web-sm
    version: "${enCoreWebSmVersion}"
    license: MIT
    metadata:
      description: "English pipeline optimized for CPU (spaCy / Explosion, mirrored on Hugging Face)"
      homepage: "https://github.com/explosion/spacy-models"
`;
writeFileSync(resolve(outDir, 'fossa-deps.yml'), fossaDepsYml);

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
