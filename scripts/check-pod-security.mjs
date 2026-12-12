/**
 * Reads rendered chart manifests on stdin and checks every pod in them,
 * including the scan Job template the API uses, against the Kubernetes
 * "restricted" pod security standard. OpenShift fills these fields in by
 * itself; a cluster that enforces the standard refuses pods without them.
 * Run by scripts/helm-validate.sh.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { parseAllDocuments } = createRequire(new URL("../apps/api/package.json", import.meta.url))("yaml");

const SECCOMP = ["RuntimeDefault", "Localhost"];
const VOLUMES = [
  "configMap", "csi", "downwardAPI", "emptyDir", "ephemeral", "image", "persistentVolumeClaim", "projected", "secret",
];
const problems = [];
let pods = 0;

function checkPod(name, spec) {
  pods += 1;
  const pod = spec.securityContext ?? {};
  for (const field of ["hostNetwork", "hostPID", "hostIPC"]) {
    if (spec[field]) problems.push(`${name}: ${field}`);
  }
  for (const volume of spec.volumes ?? []) {
    const type = Object.keys(volume).find((key) => key !== "name");
    if (type && !VOLUMES.includes(type)) problems.push(`${name}: volume ${volume.name} is a ${type}`);
  }
  for (const container of [...(spec.initContainers ?? []), ...spec.containers]) {
    const own = container.securityContext ?? {};
    const missing = [];
    if (own.allowPrivilegeEscalation !== false) missing.push("allowPrivilegeEscalation: false");
    if (!own.capabilities?.drop?.includes("ALL")) missing.push("capabilities.drop: [ALL]");
    if ((own.runAsNonRoot ?? pod.runAsNonRoot) !== true) missing.push("runAsNonRoot: true");
    if ((own.runAsUser ?? pod.runAsUser) === 0) missing.push("a runAsUser other than 0");
    if (!SECCOMP.includes((own.seccompProfile ?? pod.seccompProfile)?.type)) missing.push("seccompProfile.type: RuntimeDefault");
    if (missing.length > 0) problems.push(`${name}, container ${container.name}: needs ${missing.join(", ")}`);
  }
}

function checkObject(object) {
  if (!object) return;
  const name = `${object.kind} ${object.metadata?.name}`;
  if (object.kind === "Pod") checkPod(name, object.spec);
  else if (object.kind === "CronJob") checkPod(name, object.spec.jobTemplate.spec.template.spec);
  else if (object.spec?.template?.spec?.containers) checkPod(name, object.spec.template.spec);
  if (object.kind === "ConfigMap") {
    for (const [key, value] of Object.entries(object.data ?? {})) {
      if (key.endsWith("job-template.json")) checkObject(JSON.parse(value));
    }
  }
}

for (const document of parseAllDocuments(readFileSync(0, "utf8"))) checkObject(document.toJS());

for (const problem of problems) console.error(`  ✗ ${problem}`);
if (pods === 0) console.error("  ✗ no pods found in the rendered chart");
if (problems.length > 0 || pods === 0) process.exit(1);
console.log(`  ✓ all ${pods} pods meet the restricted pod security standard`);
