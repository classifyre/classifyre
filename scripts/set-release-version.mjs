import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const packageJsonPaths = [
  "package.json",
  "apps/api/package.json",
  "apps/marketing/package.json",
  "apps/documentation/package.json",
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
const valuesYaml = await fs.readFile(path.join(repoRoot, "helm/classifyre/values.yaml"), "utf8");

// Zero-dependency lookup: release.yml and advance-develop.sh run this script
// before `bun install`, so it cannot import packages from node_modules.
// Finds the `tag:` sibling at the same indentation level as `repository: <repo>`.
function tagInValues(repository) {
  const lines = valuesYaml.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)repository:\s*["']?([^"'\s#]+)["']?\s*(?:#.*)?$/);
    if (!match || match[2] !== repository) continue;
    const indent = match[1];
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (!line.trim() || /^\s*#/.test(line)) continue;
      if (!line.startsWith(indent)) break;
      const tagMatch = line.match(new RegExp(`^${indent}tag:\\s*["']?([^"'\\s#]+)["']?\\s*(?:#.*)?$`));
      if (tagMatch) return tagMatch[1];
    }
  }
  throw new Error(`No tag for ${repository} in helm/classifyre/values.yaml (Chart.yaml lists it in artifacthub.io/images)`);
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

// server.json is our entry in the MCP Registry. It names a published image, so
// it keeps the last release while develop is on a SNAPSHOT.
if (!prerelease) {
  const serverJsonPath = path.join(repoRoot, "server.json");
  const serverJson = JSON.parse(await fs.readFile(serverJsonPath, "utf8"));
  const dockerfile = await fs.readFile(path.join(repoRoot, "docker/Dockerfile"), "utf8");
  if (!dockerfile.includes(`LABEL io.modelcontextprotocol.server.name="${serverJson.name}"`)) {
    throw new Error(`docker/Dockerfile has no label with the name in server.json (${serverJson.name})`);
  }
  serverJson.version = version;
  for (const entry of serverJson.packages) {
    entry.identifier = entry.identifier.replace(/:[^:/]+$/, `:${version}`);
  }
  await fs.writeFile(serverJsonPath, `${JSON.stringify(serverJson, null, 2)}\n`, "utf8");
}

console.log(`Updated release version to ${version}${pythonVersion !== version ? ` (Python: ${pythonVersion})` : ""}`);
