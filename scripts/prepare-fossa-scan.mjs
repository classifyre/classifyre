#!/usr/bin/env bun
/**
 * Stages a clean, fast FOSSA scan directory containing only shipped Classifyre
 * product runtime dependency manifests:
 *   - JS/TS monorepo lockfile (`bun.lock`) scoped to shipped runtime workspaces
 *     with `devDependencies` stripped (matching `Dockerfile --production`), so
 *     non-shipped workspaces (`apps/studio` / Remotion, `apps/e2e`,
 *     `apps/marketing`, `apps/documentation`, `packages/devops`, lint/tsconfig
 *     packages) and build/test dev tools are excluded.
 *   - Python CLI lockfile (`apps/cli/uv.lock`, `GraphBreadth: complete`) with
 *     all shipped connector/detector dependency groups promoted into the root
 *     `classifyre-cli` dependencies in the staged copy (excluding `dev` and
 *     `interactive`). Using `uv.lock` directly instead of a flat
 *     `requirements.txt` preserves exact transitive pins (`certifi`, `urllib3`,
 *     `idna`, `chardet`) so FOSSA does not re-resolve stale server snapshots.
 *     Direct-URL mirror wheels (`en-core-web-sm`, MIT-licensed Explosion spaCy
 *     model) are declared explicitly in `fossa-deps.yml`.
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

// 2. Stage apps/cli/uv.lock (complete dependency graph) with all shipped
//    connector/detector groups promoted into classifyre-cli's dependencies and
//    dev/interactive groups excluded.
const cliOutDir = resolve(outDir, 'apps/cli');
mkdirSync(cliOutDir, { recursive: true });
cpSync(resolve(repoRoot, 'apps/cli/pyproject.toml'), resolve(cliOutDir, 'pyproject.toml'));

const stageUvScript = `
import json, re, sys, tomllib
from pathlib import Path

src_lock = Path(sys.argv[1])
dst_lock = Path(sys.argv[2])
excluded_groups = set(sys.argv[3].split(",")) if sys.argv[3] else set()

raw = src_lock.read_text(encoding="utf-8")
data = tomllib.loads(raw)

# Collect all shipped dependency names from classifyre-cli base + non-excluded groups
root_pkg = next(p for p in data["package"] if p["name"] == "classifyre-cli")
shipped = {}
for dep in root_pkg.get("dependencies", []):
    shipped[dep["name"]] = dep
for group, deps in root_pkg.get("dev-dependencies", {}).items():
    if group in excluded_groups:
        continue
    for dep in deps:
        shipped.setdefault(dep["name"], dep)

# Remove direct-URL wheel en-core-web-sm (declared as MIT in fossa-deps.yml)
en_core_ver = "3.8.0"
for p in data["package"]:
    if p["name"] == "en-core-web-sm":
        en_core_ver = p.get("version", en_core_ver)
        break
shipped.pop("en-core-web-sm", None)

# Compute reachable package names from classifyre-cli's shipped dependencies so
# dev-only / interactive-only packages (pytest, ruff, mypy, ipython) are pruned.
pkg_deps = {}
for p in data["package"]:
    pkg_deps.setdefault(p["name"], set()).update(
        d["name"] for d in p.get("dependencies", [])
    )
reachable = {"classifyre-cli"}
stack = list(shipped.keys())
while stack:
    cur = stack.pop()
    if cur in reachable or cur == "en-core-web-sm":
        continue
    reachable.add(cur)
    for nxt in pkg_deps.get(cur, ()):
        if nxt not in reachable:
            stack.append(nxt)

# Split uv.lock into header + [[package]] blocks so formatting of every other
# package block stays valid TOML untouched.
parts = re.split(r"(?m)^(?=\\[\\[package\\]\\]$)", raw)
header, blocks = parts[0], parts[1:]

new_blocks = []
for block in blocks:
    m = re.search(r'(?m)^name = "([^"]+)"$', block)
    if not m:
        new_blocks.append(block)
        continue
    name = m.group(1)
    if name not in reachable:
        continue
    if name == "classifyre-cli":
        dep_lines = []
        for dep_name in sorted(shipped):
            dep = shipped[dep_name]
            fields = [f'name = {json.dumps(dep["name"])}']
            if "marker" in dep:
                fields.append(f'marker = {json.dumps(dep["marker"])}')
            dep_lines.append("    { " + ", ".join(fields) + " },")
        deps_toml = "dependencies = [\\n" + "\\n".join(dep_lines) + "\\n]\\n"
        rebuilt = (
            "[[package]]\\n"
            f'name = "classifyre-cli"\\n'
            f'version = {json.dumps(root_pkg["version"])}\\n'
            'source = { editable = "." }\\n'
            + deps_toml
            + "\\n"
        )
        new_blocks.append(rebuilt)
    else:
        new_blocks.append(block)

dst_lock.write_text(header + "".join(new_blocks), encoding="utf-8")
# Sanity-check the rewritten uv.lock parses cleanly as TOML
tomllib.loads(dst_lock.read_text(encoding="utf-8"))
print(en_core_ver)
`;

const stageUv = spawnSync(
  'python3',
  [
    '-c',
    stageUvScript,
    resolve(repoRoot, 'apps/cli/uv.lock'),
    resolve(cliOutDir, 'uv.lock'),
    EXCLUDED_PYTHON_GROUPS.join(','),
  ],
  { encoding: 'utf8' },
);

if (stageUv.status !== 0) {
  console.error('Failed to stage apps/cli/uv.lock:');
  console.error(stageUv.stderr || stageUv.stdout);
  process.exit(stageUv.status ?? 1);
}

const enCoreWebSmVersion = stageUv.stdout.trim() || '3.8.0';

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
