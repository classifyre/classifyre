"use client";

import * as React from "react";
import { toast } from "sonner";
import { useTranslation } from "@/hooks/use-translation";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

/** The tables the person may query, and a way to ask for them again. */
export function useQueryCatalog(enabled = true) {
  const { t } = useTranslation();
  const [catalog, setCatalog] = React.useState<QueryCatalog | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [asked, setAsked] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setFailed(false);
    fetchCatalog()
      .then((next) => alive && setCatalog(next))
      .catch(async (cause) => {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.catalogFailed"),
        );
        if (!alive) return;
        setFailed(true);
        toast.error(why);
      });
    return () => {
      alive = false;
    };
  }, [enabled, asked, t]);
  const refresh = React.useCallback(() => setAsked((n) => n + 1), []);
  return { catalog, failed, refresh };
}
