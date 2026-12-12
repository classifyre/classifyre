/**
 * Renders the chart with every `helm install` / `helm upgrade --install`
 * command the READMEs give, so a value the chart starts to require cannot
 * leave them broken. Run by scripts/helm-validate.sh.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chart = resolve(repoRoot, "helm/classifyre");
const files = ["README.md", "helm/classifyre/README.md.gotmpl", "dockerhub/helm.md"];
// What a reader's own values file starts from.
const valuesFile = resolve(chart, "values-production.example.yaml");

let failed = 0;
let checked = 0;

for (const file of files) {
  const text = readFileSync(resolve(repoRoot, file), "utf8");
  const commands = [...text.matchAll(/```bash\n([\s\S]*?)```/g)]
    .flatMap(([, block]) => block.replace(/\\\n\s*/g, " ").split("\n"))
    .filter((line) => /^helm (install|upgrade --install) classifyre /.test(line));
  if (commands.length === 0) {
    console.error(`  ✗ ${file}: no install command found`);
    failed += 1;
  }
  for (const command of commands) {
    const words = [...command.matchAll(/'([^']*)'|((?:[^\s']|'[^']*')+)/g)].map(
      ([, quoted, plain]) => quoted ?? plain.replace(/'/g, ""),
    );
    const args = ["template", "classifyre", chart];
    for (let i = 0; i < words.length; i += 1) {
      if (words[i] === "--set") args.push("--set", words[(i += 1)]);
      if (words[i] === "-f") {
        args.push("-f", valuesFile);
        i += 1;
      }
    }
    checked += 1;
    try {
      execFileSync("helm", args, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    } catch (error) {
      console.error(`  ✗ ${file}: ${command}\n    ${String(error.stderr).split("\n").find((line) => line.startsWith("Error:")) ?? error.message}`);
      failed += 1;
    }
  }
}

if (failed > 0) process.exit(1);
console.log(`  ✓ ${checked} documented install commands render`);
