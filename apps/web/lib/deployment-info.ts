/**
 * How this instance was installed, which decides what "update" means.
 * Read from the web server's environment at request time (never inlined at
 * build time: one web image serves both distributions).
 */
export type DeploymentInfo =
  | { kind: "docker" }
  | {
      kind: "kubernetes";
      release: string | null;
      namespace: string | null;
      /** Chart values that fix an image tag, so a new chart alone changes nothing. */
      pinnedImageTags: string[];
    }
  | { kind: "unknown" };

export function deploymentInfo(
  env: Record<string, string | undefined>,
): DeploymentInfo {
  if (env["CLASSIFYRE_ALLINONE"] === "1") return { kind: "docker" };
  if (!env["KUBERNETES_SERVICE_HOST"]) return { kind: "unknown" };
  return {
    kind: "kubernetes",
    release: env["CLASSIFYRE_HELM_RELEASE"] || null,
    namespace: env["CLASSIFYRE_HELM_NAMESPACE"] || null,
    pinnedImageTags: (env["CLASSIFYRE_HELM_PINNED_TAGS"] ?? "")
      .split(",")
      .map((key) => key.trim())
      .filter(Boolean),
  };
}
