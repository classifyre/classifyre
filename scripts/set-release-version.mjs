import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const packageJsonPaths = [
  "package.json",
  "apps/api/package.json",
  "apps/blog/package.json",
  "apps/docs/package.json",
  "apps/web/package.json",
  "apps/cli/package.json",
  "packages/api-client/package.json",
  "packages/devops/package.json",
  "packages/schemas/package.json",
];

const chartYamlPath = path.join(repoRoot, "helm/classifyre/Chart.yaml");

const pyprojectTomlPaths = [
  "apps/cli/pyproject.toml",
  "packages/schemas/pyproject.toml",
];

const version = process.argv[2]?.trim();

if (!version || !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/.test(version)) {
  console.error("Usage: node scripts/set-release-version.mjs <major.minor.patch[-prerelease]>");
  process.exit(1);
}

const baseVersion = version.replace(/-.*$/, "");
const prerelease = version.includes("-") ? version.replace(/^[^-]+-/, "") : null;
const pythonVersion = prerelease === "SNAPSHOT" ? `${baseVersion}.dev0` : version;

for (const relativePath of packageJsonPaths) {
  const packageJsonPath = path.join(repoRoot, relativePath);
  const packageJson = JSON.parse(await fs.readFile(packageJsonPath, "utf8"));
  packageJson.version = version;
  await fs.writeFile(
    packageJsonPath,
    `${JSON.stringify(packageJson, null, 2)}\n`,
    "utf8",
  );
}

const chartYaml = await fs.readFile(chartYamlPath, "utf8");
const valuesDoc = parseYaml(await fs.readFile(path.join(repoRoot, "helm/classifyre/values.yaml"), "utf8"));

function findImageTag(node, repository) {
  if (!node || typeof node !== "object") return undefined;
  if (node.repository === repository && node.tag !== undefined && String(node.tag).trim()) {
    return String(node.tag).trim();
  }
  for (const child of Object.values(node)) {
    const found = findImageTag(child, repository);
    if (found) return found;
  }
  return undefined;
}

// The tag values.yaml gives a third-party image.
function tagInValues(repository) {
  const value = findImageTag(valuesDoc, repository);
  if (!value) {
    throw new Error(`No tag for ${repository} in helm/classifyre/values.yaml (Chart.yaml lists it in artifacthub.io/images)`);
  }
  return value;
}

const updatedChartYaml = chartYaml
  .replace(/^version:\s*.+$/m, `version: ${version}`)
  .replace(/^appVersion:\s*.+$/m, `appVersion: "${version}"`)
  .replace(/^(\s+image: )(\S+):[^:\s]+$/gm, (_, prefix, image) => {
    const tag = image.startsWith("docker.io/classifyre/") ? version : tagInValues(image);
    return `${prefix}${image}:${tag}`;
  });

await fs.writeFile(chartYamlPath, updatedChartYaml, "utf8");

for (const relativePath of pyprojectTomlPaths) {
  const tomlPath = path.join(repoRoot, relativePath);
  const toml = await fs.readFile(tomlPath, "utf8");
  const updated = toml.replace(/^version\s*=\s*".+?"$/m, `version = "${pythonVersion}"`);
  await fs.writeFile(tomlPath, updated, "utf8");
}

console.log(`Updated release version to ${version}${pythonVersion !== version ? ` (Python: ${pythonVersion})` : ""}`);
