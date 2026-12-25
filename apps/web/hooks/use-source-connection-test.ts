"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ConnectionTestStatusDto } from "@workspace/api-client";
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

/** What is tested, and how: a source, or a bucket that files are kept in. */
export interface ConnectionTestTarget<Key> {
  /** Starts the test; `id` is what it is asked for and stopped by from then on. */
  start(key: Key): Promise<{ id: string; test: ConnectionTestStatusDto }>;
  get(id: string): Promise<ConnectionTestStatusDto | null>;
  cancel(id: string): Promise<unknown>;
}

const SOURCE: ConnectionTestTarget<string> = {
  start: async (id) => ({
    id,
    test: await api.sources.sourcesControllerStartConnectionTest({ id }),
  }),
  get: (id) => api.sources.sourcesControllerGetConnectionTest({ id }),
  cancel: (id) => api.sources.sourcesControllerCancelConnectionTest({ id }),
};

export function useSourceConnectionTest() {
  return useConnectionTest(SOURCE);
}

const POLL_INTERVAL_MS = 900;
const MAX_TRANSIENT_POLL_ERRORS = 4;

/** `target` must stay the same object: it is not state. */
export function useConnectionTest<Key>(target: ConnectionTestTarget<Key>) {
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
  const activeIdRef = useRef<string | null>(null);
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
    const id = activeIdRef.current;
    activeIdRef.current = null;

    setIsTesting(false);
    setDialog((current) => ({
      ...current,
      open: false,
    }));

    if (id) {
      toast.info(t("sources.testConnection.cancelled"));
      void target.cancel(id).catch((error) => {
        console.error("Failed to cancel connection test:", error);
      });
    }
  }, [clearPollWait, t, target]);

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
      resolveKey: () => Promise<Key | null>,
      options?: {
        getSaveFailureMessage?: () => string;
        /** Somebody goes on right away when it worked: nothing to read. */
        closeOnSuccess?: boolean;
      },
    ): Promise<{ id: string; test: ConnectionTestStatusDto } | null> => {
      const gen = runGenRef.current + 1;
      runGenRef.current = gen;
      clearPollWait();
      activeIdRef.current = null;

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
        const key = await resolveKey();
        if (isStale()) return null;

        if (key === null) {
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
          return null;
        }

        const { id, test: started } = await target.start(key);
        if (isStale()) {
          void target.cancel(id).catch(() => undefined);
          return null;
        }
        activeIdRef.current = id;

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
          if (isStale()) return null;

          try {
            const status = await target.get(id);
            if (isStale()) return null;

            consecutivePollErrors = 0;
            const logs = Array.isArray(status?.logs) ? status.logs : [];

            if (status?.status === "SUCCESS") {
              activeIdRef.current = null;
              setIsTesting(false);
              setDialog({
                open: !options?.closeOnSuccess,
                status: "success",
                message: status.message || t("sources.new.connectionOk"),
                logs,
                startedAt: status.startedAt ?? startedAt,
              });
              return { id, test: status };
            }

            if (status?.status === "FAILURE") {
              activeIdRef.current = null;
              setIsTesting(false);
              setDialog({
                open: true,
                status: "error",
                message: status.message || t("sources.new.connectionFailed"),
                logs,
                startedAt: status.startedAt ?? startedAt,
              });
              return null;
            }

            if (status?.status === "CANCELLED") {
              activeIdRef.current = null;
              setIsTesting(false);
              setDialog((current) => ({
                ...current,
                open: false,
                logs,
              }));
              return null;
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
            if (isStale()) return null;
            consecutivePollErrors += 1;
            if (consecutivePollErrors >= MAX_TRANSIENT_POLL_ERRORS) {
              throw pollError;
            }
          }
        }
      } catch (error) {
        if (isStale()) return null;
        console.error("Failed to test connection:", error);
        activeIdRef.current = null;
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
      return null;
    },
    [clearPollWait, sleepPoll, t, target],
  );

  return {
    isTesting,
    dialog,
    runTest,
    cancelTest,
    handleOpenChange,
  };
}
