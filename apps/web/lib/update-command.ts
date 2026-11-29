import { dockerImageRef, helmChartRef } from "@workspace/ui/lib/site-links";
import type { DeploymentInfo } from "./deployment-info";

/** What the person copies. One line each, so it works in any shell. */
export function updateCommand(
  deployment: DeploymentInfo,
  releaseTag: string,
): string | null {
  const version = releaseTag.replace(/^v/, "");
  // It goes into a shell command: nothing but a version number.
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;

  if (deployment.kind === "docker") {
    // The same for everyone: the updater reads how the container was started.
    return `docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock ${dockerImageRef}:${version} upgrade`;
  }
  if (deployment.kind === "kubernetes") {
    const parts = [
      "helm upgrade",
      deployment.release ?? "<release>",
      helmChartRef,
      `--version ${version}`,
      `-n ${deployment.namespace ?? "<namespace>"}`,
      "--reset-then-reuse-values",
      ...deployment.pinnedImageTags.map((key) => `--set ${key}=${version}`),
    ];
    return parts.join(" ");
  }
  return null;
}
