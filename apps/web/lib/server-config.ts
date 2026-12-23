/**
 * Server-side runtime configuration.
 *
 * Values come from the API's health payload when reachable (authoritative for
 * runtime checks such as local-volume writability in all-in-one Docker and for
 * local dev where Next.js runs outside the cluster) and fall back to
 * deployment environment variables set by the Helm chart or all-in-one image.
 *
 * They MUST only be read from server components or server actions — they are
 * never available in the client bundle.
 */

import { apiBaseUrls } from "@/lib/api-upstream";

export type FileUploadsDisabledReason =
  | "s3_not_configured"
  | "local_dir_unwritable";

export interface ServerConfig {
  /**
   * True when scan logs survive the run.
   *
   * Mirrors the backend's own fallback order in
   * apps/api/src/cli-runner/runner-log-storage.service.ts: a local directory
   * when RUNNER_LOG_DIR is set (the all-in-one Docker image), otherwise
   * S3-compatible object storage when S3_BUCKET is (the Helm chart, from
   * objectStorage.enabled via S3_CONFIGURED). When neither is configured, logs
   * stream live and are gone once the run ends — which is what the log viewer
   * warns about.
   */
  logsPersisted: boolean;

  /**
   * True when uploaded source files (Sandbox and custom notebook uploads) can
   * be stored — either in S3-compatible object storage or in a verified
   * writable local directory in the all-in-one Docker image.
   */
  fileUploadsEnabled: boolean;

  /** Why file uploads are disabled, or null when enabled. */
  fileUploadsDisabledReason: FileUploadsDisabledReason | null;
}

/**
 * Synchronous env-based fallback configuration.
 */
export function getServerConfig(): ServerConfig {
  const s3Configured =
    process.env.S3_CONFIGURED === "true" ||
    (process.env.S3_CONFIGURED !== "false" && !!process.env.S3_BUCKET);
  const localUploadsConfigured =
    !!process.env.UPLOADED_FILES_DIR || process.env.CLASSIFYRE_ALLINONE === "1";
  const fileUploadsEnabled = s3Configured || localUploadsConfigured;

  return {
    logsPersisted: !!process.env.RUNNER_LOG_DIR || s3Configured,
    fileUploadsEnabled,
    fileUploadsDisabledReason: fileUploadsEnabled ? null : "s3_not_configured",
  };
}

interface HealthFileUploadsPayload {
  fileUploads?: {
    enabled?: unknown;
    reason?: unknown;
  };
}

function parseDisabledReason(value: unknown): FileUploadsDisabledReason | null {
  if (value === "s3_not_configured" || value === "local_dir_unwritable") {
    return value;
  }
  return null;
}

/**
 * Loads runtime configuration for server layouts, preferring the live API
 * status over static web env vars (required when Next.js runs outside the
 * cluster in local dev, and to reflect runtime writability checks in
 * all-in-one Docker).
 */
export async function loadServerConfig(): Promise<ServerConfig> {
  const fallback = getServerConfig();

  for (const base of apiBaseUrls()) {
    try {
      const response = await fetch(`${base}/`, {
        cache: "no-store",
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as HealthFileUploadsPayload;
      if (typeof payload.fileUploads?.enabled === "boolean") {
        const enabled = payload.fileUploads.enabled;
        return {
          ...fallback,
          fileUploadsEnabled: enabled,
          fileUploadsDisabledReason: enabled
            ? null
            : (parseDisabledReason(payload.fileUploads.reason) ??
              "s3_not_configured"),
        };
      }
      return fallback;
    } catch {
      // Try next candidate or fall back to env vars.
    }
  }

  return fallback;
}
