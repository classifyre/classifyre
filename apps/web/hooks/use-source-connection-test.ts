"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@workspace/api-client";
import { toast } from "sonner";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useTranslation } from "@/hooks/use-translation";
import type { TestConnectionStatus } from "@/components/test-connection-dialog";

export interface TestConnectionDialogState {
  open: boolean;
  status: TestConnectionStatus;
  message: string;
  logs: string[];
  startedAt: string | null;
}

const POLL_INTERVAL_MS = 900;
const MAX_TRANSIENT_POLL_ERRORS = 4;

export function useSourceConnectionTest() {
  const { t } = useTranslation();
  const [isTesting, setIsTesting] = useState(false);
  const [dialog, setDialog] = useState<TestConnectionDialogState>({
    open: false,
    status: "loading",
    message: "",
    logs: [],
    startedAt: null,
  });

  const runGenRef = useRef(0);
  const activeSourceIdRef = useRef<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollWakeRef = useRef<(() => void) | null>(null);

  const clearPollWait = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (pollWakeRef.current) {
      const wake = pollWakeRef.current;
      pollWakeRef.current = null;
      wake();
    }
  }, []);

  const sleepPoll = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        pollWakeRef.current = resolve;
        pollTimerRef.current = setTimeout(() => {
          pollTimerRef.current = null;
          pollWakeRef.current = null;
          resolve();
        }, ms);
      }),
    [],
  );

  useEffect(() => {
    return () => {
      runGenRef.current += 1;
      clearPollWait();
    };
  }, [clearPollWait]);

  const cancelTest = useCallback(() => {
    runGenRef.current += 1;
    clearPollWait();
    const sourceId = activeSourceIdRef.current;
    activeSourceIdRef.current = null;

    setIsTesting(false);
    setDialog((current) => ({
      ...current,
      open: false,
    }));

    if (sourceId) {
      toast.info(t("sources.testConnection.cancelled"));
      void api.sources
        .sourcesControllerCancelConnectionTest({ id: sourceId })
        .catch((error) => {
          console.error("Failed to cancel connection test:", error);
        });
    }
  }, [clearPollWait, t]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open && isTesting) {
        cancelTest();
        return;
      }
      setDialog((current) => ({
        ...current,
        open,
      }));
    },
    [cancelTest, isTesting],
  );

  const runTest = useCallback(
    async (
      resolveSourceId: () => Promise<string | null>,
      options?: {
        getSaveFailureMessage?: () => string;
      },
    ) => {
      const gen = runGenRef.current + 1;
      runGenRef.current = gen;
      clearPollWait();
      activeSourceIdRef.current = null;

      const startedAt = new Date().toISOString();
      setIsTesting(true);
      setDialog({
        open: true,
        status: "loading",
        message: t("sources.new.testingConnection"),
        logs: [`[ui] ${t("sources.testConnection.logSaving")}`],
        startedAt,
      });

      const isStale = () => runGenRef.current !== gen;

      try {
        const sourceId = await resolveSourceId();
        if (isStale()) return;

        if (!sourceId) {
          setIsTesting(false);
          setDialog({
            open: true,
            status: "error",
            message:
              options?.getSaveFailureMessage?.() ??
              t("sources.new.incompleteSettings"),
            logs: [`[ui] ${t("sources.testConnection.logSaving")}`],
            startedAt,
          });
          return;
        }

        activeSourceIdRef.current = sourceId;

        const started = await api.sources.sourcesControllerStartConnectionTest({
          id: sourceId,
        });
        if (isStale()) {
          void api.sources
            .sourcesControllerCancelConnectionTest({ id: sourceId })
            .catch(() => undefined);
          return;
        }

        const initialLogs = Array.isArray(started?.logs) ? started.logs : [];
        if (initialLogs.length > 0) {
          setDialog((current) => ({
            ...current,
            logs: initialLogs,
            startedAt: started.startedAt ?? current.startedAt,
          }));
        }

        let consecutivePollErrors = 0;

        while (!isStale()) {
          await sleepPoll(POLL_INTERVAL_MS);
          if (isStale()) return;

          try {
            const status = await api.sources.sourcesControllerGetConnectionTest(
              { id: sourceId },
            );
            if (isStale()) return;

            consecutivePollErrors = 0;
            const logs = Array.isArray(status?.logs) ? status.logs : [];

            if (status?.status === "SUCCESS") {
              activeSourceIdRef.current = null;
              setIsTesting(false);
              setDialog({
                open: true,
                status: "success",
                message: status.message || t("sources.new.connectionOk"),
                logs,
                startedAt: status.startedAt ?? startedAt,
              });
              return;
            }

            if (status?.status === "FAILURE") {
              activeSourceIdRef.current = null;
              setIsTesting(false);
              setDialog({
                open: true,
                status: "error",
                message: status.message || t("sources.new.connectionFailed"),
                logs,
                startedAt: status.startedAt ?? startedAt,
              });
              return;
            }

            if (status?.status === "CANCELLED") {
              activeSourceIdRef.current = null;
              setIsTesting(false);
              setDialog((current) => ({
                ...current,
                open: false,
                logs,
              }));
              return;
            }

            // Still RUNNING: refresh live logs
            if (logs.length > 0) {
              setDialog((current) => ({
                ...current,
                logs,
                startedAt: status?.startedAt ?? current.startedAt,
              }));
            }
          } catch (pollError) {
            if (isStale()) return;
            consecutivePollErrors += 1;
            if (consecutivePollErrors >= MAX_TRANSIENT_POLL_ERRORS) {
              throw pollError;
            }
          }
        }
      } catch (error) {
        if (isStale()) return;
        console.error("Failed to test connection:", error);
        activeSourceIdRef.current = null;
        const errorMessage = await extractApiErrorMessage(
          error,
          t("sources.new.connectionFailed"),
        );
        setIsTesting(false);
        setDialog((current) => ({
          ...current,
          open: true,
          status: "error",
          message: errorMessage,
        }));
      }
    },
    [clearPollWait, sleepPoll, t],
  );

  return {
    isTesting,
    dialog,
    runTest,
    cancelTest,
    handleOpenChange,
  };
}
