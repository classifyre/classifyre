#!/usr/bin/env node
/**
 * Keeps docs/architecture and docs/adr equal to the code, for the parts that
 * go stale first: what is deployed, process roles, job modes, queues, source
 * folders, and links. Whether the model is valid LikeC4 is `likec4 validate`.
 *
 *   node scripts/check-architecture.mjs [--root <repository>]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootFlag = process.argv.indexOf('--root');
const ROOT =
  rootFlag > 0
    ? path.resolve(process.argv[rootFlag + 1])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = 'docs/architecture/model';
const REPO_URL = 'https://github.com/classifyre/classifyre/blob/develop/';

const problems = [];
const at = (...parts) => path.join(ROOT, ...parts);
const read = (file) => readFileSync(at(file), 'utf8');
const list = (dir) => readdirSync(at(dir)).sort();
const isDir = (file) => statSync(at(file)).isDirectory();

function walk(dir, accept, found = []) {
  for (const name of list(dir)) {
    const file = `${dir}/${name}`;
    if (isDir(file)) {
      if (name !== 'node_modules' && name !== '__pycache__') walk(file, accept, found);
    } else if (accept(name)) found.push(file);
  }
  return found;
}

const model = list(MODEL)
  .filter((name) => name.endsWith('.c4'))
  .map((name) => read(`${MODEL}/${name}`).replace(/^\s*\/\/.*$/gm, ''))
  .join('\n');

/** Every value of a metadata key in the model; lists are comma separated. */
function modelled(key) {
  return [...model.matchAll(new RegExp(`\\b${key} '([^']+)'`, 'g'))].flatMap((match) =>
    match[1].split(',').map((value) => value.trim()),
  );
}

/** Both directions: in the code but not the model, and the other way round. */
function same(what, inCode, inModel, hint) {
  if (!inCode.length) problems.push(`${what}: found none in the code, so this check is broken`);
  for (const value of new Set(inCode))
    if (!inModel.includes(value)) problems.push(`${what} "${value}" is missing in the model. ${hint}`);
  for (const value of new Set(inModel))
    if (!inCode.includes(value)) problems.push(`${what} "${value}" is in the model but not in the code. ${hint}`);
}

function noneTwice(what, values) {
  for (const value of new Set(values.filter((v, i) => values.indexOf(v) !== i)))
    problems.push(`${what} "${value}" belongs to more than one element of the model`);
}

// What the chart deploys.
const CHART = 'helm/classifyre/templates';
const workloads = list(CHART).filter(
  (name) =>
    name.endsWith('.yaml') &&
    /^kind: (Deployment|StatefulSet|DaemonSet|Job|CronJob|Cluster)\s*$/m.test(read(`${CHART}/${name}`)),
);
same('Chart workload', workloads, modelled('helm'), 'Edit deployment.c4 (metadata helm).');

// What the all-in-one image runs.
const services = walk('docker/rootfs/etc/s6-overlay/s6-rc.d', (name) => name === 'type')
  .filter((file) => /^(longrun|oneshot)\s*$/.test(read(file)))
  .map((file) => path.basename(path.dirname(file)));
same('All-in-one service', services, modelled('s6'), 'Edit deployment.c4 (metadata s6).');

// Process roles of the API image. `all` is every role at once, not one more.
const roleType = /type ServiceRole\s*=([^;]+);/.exec(read('apps/api/src/service-role.ts'))?.[1] ?? '';
const roles = [...roleType.matchAll(/'([^']+)'/g)].map((match) => match[1]).filter((role) => role !== 'all');
same('Process role', roles, modelled('role'), 'Edit containers.c4 (metadata role).');

// What a CLI job can be started for.
const launcher = read('apps/api/src/cli-runner/kubernetes-cli-job.service.ts');
const modeType = /type \w*Mode\w*\s*=([^;]+);/.exec(launcher)?.[1] ?? '';
same(
  'Job mode',
  [...modeType.matchAll(/'([^']+)'/g)].map((match) => match[1]),
  modelled('jobModes'),
  'Edit containers.c4 (metadata jobModes).',
);

// Queues.
const apiFiles = walk('apps/api/src', (name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'));
const queues = apiFiles.flatMap((file) =>
  [...read(file).matchAll(/\bconst \w*QUEUE(?:_PREFIX)?\s*=\s*'([^']+)'/g)].map((match) => match[1]),
);
same('Queue', queues, modelled('queues'), 'Edit components.c4 (metadata queues).');
noneTwice('Queue', modelled('queues'));

// Every source folder has one home.
const folders = ['apps/api/src', 'apps/cli/src'].flatMap((src) =>
  list(src)
    .filter((name) => name !== '__pycache__' && isDir(`${src}/${name}`))
    .map((name) => `${src}/${name}`),
);
const components = read(`${MODEL}/components.c4`);
const mapped = [...components.matchAll(/\bcode '([^']+)'/g)].flatMap((match) =>
  match[1].split(',').map((value) => value.trim()),
);
same('Source folder', folders, mapped, 'Edit components.c4 (metadata code).');
noneTwice('Source folder', mapped);

// Decision records.
const ADR = 'docs/adr';
const STATUS = /^status: (proposed|accepted|rejected|deprecated|superseded by ADR-\d{4})$/m;
const adrIndex = read(`${ADR}/README.md`);
const adrs = list(ADR).filter((name) => /^\d{4}-.+\.md$/.test(name));
adrs.forEach((name, i) => {
  const text = read(`${ADR}/${name}`);
  const number = name.slice(0, 4);
  if (Number(number) !== i + 1) problems.push(`${ADR}/${name}: expected number ${String(i + 1).padStart(4, '0')}`);
  const status = STATUS.exec(text)?.[1];
  if (!status) problems.push(`${ADR}/${name}: no valid status in the front matter`);
  if (!/^date: \d{4}-\d{2}-\d{2}$/m.test(text)) problems.push(`${ADR}/${name}: no date in the front matter`);
  for (const heading of ['## Context and Problem Statement', '## Considered Options', '## Decision Outcome', '### Consequences', '### Confirmation'])
    if (!text.includes(`\n${heading}\n`)) problems.push(`${ADR}/${name}: section "${heading}" is missing`);
  const row = adrIndex.split('\n').find((line) => line.startsWith('|') && line.includes(`(${name})`));
  if (!row) problems.push(`${ADR}/README.md does not list ${name}`);
  else if (status && !row.includes(status)) problems.push(`${ADR}/README.md shows another status for ${name} than "${status}"`);
});

// Gap numbers are quoted elsewhere, so each is used once.
const gapIds = [...read('docs/architecture/gaps.md').matchAll(/^### (G-\d+)\b/gm)].map((match) => match[1]);
if (!gapIds.length) problems.push('docs/architecture/gaps.md: found no gaps, so this check is broken');
noneTwice('Gap', gapIds);

// Links to files, in the documents and from the model.
const documents = [
  'AGENTS.md',
  ...walk(ADR, (name) => name.endsWith('.md')),
  ...['README.md', 'overview.md', 'gaps.md'].map((name) => `docs/architecture/${name}`),
];
for (const file of documents)
  for (const [, target] of read(file).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const linked = path.join(path.dirname(file), target.split('#')[0]);
    if (!existsSync(at(linked))) problems.push(`${file}: link to ${target} leads nowhere`);
  }
for (const [, target] of model.matchAll(/link (\S+)/g))
  if (target.startsWith(REPO_URL) && !existsSync(at(target.slice(REPO_URL.length))))
    problems.push(`${MODEL}: link to ${target} leads nowhere`);

if (problems.length) {
  console.error(`The architecture description does not match the code (${problems.length}):\n`);
  for (const problem of problems) console.error(`- ${problem}`);
  console.error('\nHow to change it: docs/architecture/README.md');
  process.exit(1);
}
console.log(
  `Architecture description matches the code: ${workloads.length} chart workloads, ${services.length} all-in-one services, ` +
    `${roles.length} roles, ${new Set(queues).size} queues, ${folders.length} source folders, ${adrs.length} decisions, ${gapIds.length} gaps.`,
);
