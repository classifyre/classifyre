/**
 * Renders the chart with every `helm install` / `helm upgrade` command the
 * READMEs and the docs site give, so a value the chart starts to require cannot
 * leave them broken. Run by scripts/helm-validate.sh.
 *
 * `-f <file>` is the block of that name on the same page (```yaml title="…"; the Next.js docs used filename=),
 * or else the production example, which is what the READMEs tell readers to
 * start from.
 */

import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chart = resolve(repoRoot, "helm/classifyre");
const exampleValues = resolve(chart, "values-production.example.yaml");
// Each of these has to have at least one.
const required = [
  "README.md",
  "helm/classifyre/README.md.gotmpl",
  "dockerhub/helm.md",
  "apps/documentation/docs/deployment/kubernetes.mdx",
  "apps/documentation/docs/deployment/openshift.mdx",
  // The command on classifyre.com and the docs home.
  "packages/ui/src/lib/helm-install.ts",
];
const files = [...new Set([...required, ...globSync("apps/documentation/docs/**/*.mdx", { cwd: repoRoot })])];
const INSTALL = /^helm (install|upgrade)( --install)? classifyre /;

const work = mkdtempSync(join(tmpdir(), "helm-commands-"));
let failed = 0;
let checked = 0;

function shellBlocks(text) {
  const lines = text.match(/helmInstallLines = \[\n([\s\S]*?)\n\];/)?.[1];
  return [
    // helm-install.ts: a list of strings, one a line of the command.
    ...(lines ? [[...lines.matchAll(/^ {2}["`](.*)["`],$/gm)].map(([, line]) => line.replace(/\\\\/g, "\\")).join("\n")] : []),
    ...[...text.matchAll(/```bash[^\n]*\n([\s\S]*?)```/g)].map(([, block]) => block),
    // The docs' <Sh>{`…`}</Sh>, a template string: `\\` in it is one backslash.
    ...[...text.matchAll(/<Sh>\{`([\s\S]*?)`\}<\/Sh>/g)].map(([, block]) => block.replace(/\\\\/g, "\\")),
  ];
}

/** name → the paths of the page's blocks with that file name, in order. */
function valuesBlocks(text) {
  const blocks = new Map();
  for (const [, name, yaml] of text.matchAll(/```yaml (?:filename|title)="([^"]+)"\n([\s\S]*?)```/g)) {
    const path = join(work, `${checked}-${blocks.size}-${(blocks.get(name) ?? []).length}-${name}`);
    writeFileSync(path, yaml);
    blocks.set(name, [...(blocks.get(name) ?? []), path]);
  }
  return blocks;
}

for (const file of files) {
  const text = readFileSync(resolve(repoRoot, file), "utf8");
  const commands = shellBlocks(text)
    .flatMap((block) => block.replace(/\\\n\s*/g, " ").split("\n"))
    .filter((line) => INSTALL.test(line));
  if (commands.length === 0) {
    if (required.includes(file)) {
      console.error(`  ✗ ${file}: no install command found`);
      failed += 1;
    }
    continue;
  }
  const blocks = valuesBlocks(text);
  for (const command of commands) {
    const words = [...command.matchAll(/(?:[^\s'"]|'[^']*'|"[^"]*")+/g)].map(([word]) => word.replace(/['"]/g, ""));
    const args = ["template", "classifyre", chart];
    const given = [];
    // An upgrade on top of what is already set.
    if (words.includes("--reset-then-reuse-values")) args.push("-f", exampleValues);
    for (let i = 0; i < words.length; i += 1) {
      if (words[i] === "--set") args.push("--set", words[(i += 1)]);
      if (words[i] === "-f") {
        const paths = blocks.get(words[(i += 1)]) ?? [exampleValues];
        given.push(...paths);
        args.push(...paths.flatMap((path) => ["-f", path]));
      }
    }
    checked += 1;
    try {
      const rendered = execFileSync("helm", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 64 * 1024 * 1024,
      });
      // `ingress.host` alone only names the address; it opens nothing.
      const setsHost = given.some((path) => /^ingress:\n(?:[ #].*\n|\n)*? {2}host: /m.test(readFileSync(path, "utf8")));
      if (setsHost && !/^kind: Ingress$/m.test(rendered)) {
        throw Object.assign(new Error(), { stderr: "Error: its values set ingress.host, but no Ingress is created (ingress.enabled)" });
      }
    } catch (error) {
      const reason = String(error.stderr).split("\n").find((line) => line.startsWith("Error:"));
      console.error(`  ✗ ${file}: ${command}\n    ${reason ?? error.message}`);
      failed += 1;
    }
  }
}

rmSync(work, { recursive: true, force: true });
if (failed > 0) process.exit(1);
console.log(`  ✓ ${checked} documented install commands render`);
