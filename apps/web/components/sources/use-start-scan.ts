"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@workspace/api-client";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { nsPath } from "@/lib/ns-path";
import { isRunnerStatusRunning } from "@/lib/runner-status-badge";
import { scanPath } from "@/lib/scan-path";

export interface StartScan {
  start: (fullRescan?: boolean) => Promise<void>;
  starting: boolean;
  /** Starting, or a scan of the source is under way. */
  busy: boolean;
  error: string | null;
}

/** Starts a scan of a source and opens it. */
export function useStartScan(
  sourceId: string,
  status: string | null | undefined,
): StartScan {
  const { t } = useTranslation();
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async (fullRescan = false) => {
    if (!sourceId) return;
    setStarting(true);
    setError(null);
    try {
      const scan = await api.runners.cliRunnerControllerStartRunner({
        sourceId,
        startRunnerDto: { triggerType: "MANUAL", forceFullRescan: fullRescan },
      });
      if (scan?.id) router.push(nsPath(scanPath(sourceId, scan.id)));
    } catch (cause) {
      setError(await extractApiErrorMessage(cause, t("scans.failedToStart")));
    } finally {
      setStarting(false);
    }
  };
  return {
    start,
    starting,
    busy: starting || isRunnerStatusRunning(status),
    error,
  };
}
