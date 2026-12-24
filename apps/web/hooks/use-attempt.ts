"use client";

import * as React from "react";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

/**
 * One request at a time from a button: `busy` while it is going on, and
 * `onError` with what to tell the person when it fails.
 */
export function useAttempt(onError: (message: string) => void) {
  const [busy, setBusy] = React.useState(false);
  const attempt = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      onError(await extractApiErrorMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };
  return { busy, attempt };
}
