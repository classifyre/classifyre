/**
 * Reads rendered chart manifests on stdin and checks every pod in them,
 * including the scan Job template the API uses, against the Kubernetes
 * "restricted" pod security standard. OpenShift fills these fields in by
 * itself; a cluster that enforces the standard refuses pods without them.
 * Run by scripts/helm-validate.sh.
 */

import { readFileSync } from "node:fs";
import { parseAllDocuments } from "yaml";

const SECCOMP = ["RuntimeDefault", "Localhost"];
const SELINUX_TYPES = ["", "container_t", "container_init_t", "container_kvm_t", "container_engine_t"];
const VOLUMES = [
  "configMap", "csi", "downwardAPI", "emptyDir", "ephemeral", "image", "persistentVolumeClaim", "projected", "secret",
];
const problems = [];
let pods = 0;

function checkSeLinux(label, seLinuxOptions) {
  if (!seLinuxOptions) return;
  if (seLinuxOptions.type && !SELINUX_TYPES.includes(seLinuxOptions.type)) {
    problems.push(`${label}: seLinuxOptions.type ${seLinuxOptions.type} is not allowed`);
  }
  if (seLinuxOptions.user) problems.push(`${label}: seLinuxOptions.user must be unset`);
  if (seLinuxOptions.role) problems.push(`${label}: seLinuxOptions.role must be unset`);
}

function checkPod(name, spec) {
  pods += 1;
  const pod = spec.securityContext ?? {};
  for (const field of ["hostNetwork", "hostPID", "hostIPC"]) {
    if (spec[field]) problems.push(`${name}: ${field}`);
  }
  checkSeLinux(name, pod.seLinuxOptions);
  for (const volume of spec.volumes ?? []) {
    const type = Object.keys(volume).find((key) => key !== "name");
    if (type && !VOLUMES.includes(type)) problems.push(`${name}: volume ${volume.name} is a ${type}`);
  }
  const containers = [
    ...(spec.initContainers ?? []),
    ...(spec.containers ?? []),
    ...(spec.ephemeralContainers ?? []),
  ];
  for (const container of containers) {
    const own = container.securityContext ?? {};
    const label = `${name}, container ${container.name}`;
    const missing = [];
    if (own.privileged === true) problems.push(`${label}: privileged must not be true`);
    if (own.procMount && own.procMount !== "Default") problems.push(`${label}: procMount ${own.procMount} is not allowed`);
    checkSeLinux(label, own.seLinuxOptions);
    for (const port of container.ports ?? []) {
      if (port.hostPort && port.hostPort !== 0) {
        problems.push(`${label}: hostPort ${port.hostPort} is not allowed`);
      }
    }
    const disallowedCaps = (own.capabilities?.add ?? []).filter((cap) => cap !== "NET_BIND_SERVICE");
    if (disallowedCaps.length > 0) {
      problems.push(`${label}: capabilities.add [${disallowedCaps.join(", ")}] is not allowed`);
    }
    if (own.allowPrivilegeEscalation !== false) missing.push("allowPrivilegeEscalation: false");
    if (!own.capabilities?.drop?.includes("ALL")) missing.push("capabilities.drop: [ALL]");
    if ((own.runAsNonRoot ?? pod.runAsNonRoot) !== true) missing.push("runAsNonRoot: true");
    if ((own.runAsUser ?? pod.runAsUser) === 0) missing.push("a runAsUser other than 0");
    if (!SECCOMP.includes((own.seccompProfile ?? pod.seccompProfile)?.type)) missing.push("seccompProfile.type: RuntimeDefault");
    if (missing.length > 0) problems.push(`${label}: needs ${missing.join(", ")}`);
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
