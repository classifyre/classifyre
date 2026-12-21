"use client";

import * as React from "react";
import { Loader2, Play } from "lucide-react";
import { Alert, AlertDescription, Button } from "@workspace/ui/components";
import { ResultsGrid } from "@/components/data-query/results-grid";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage } from "@/lib/data-products";
import {
  fetchRows,
  runErrorMessage,
  startQuery,
  waitForRun,
  type QueryRows,
} from "@/lib/data-query";

/** A first look at the rows, with the rights of whoever is looking. */
export function TryOutput({ sql }: { sql: string }) {
  const { t } = useTranslation();
  const [rows, setRows] = React.useState<QueryRows | null>(null);
  const [running, setRunning] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const tryIt = async () => {
    setRunning(true);
    setProblem(null);
    setRows(null);
    try {
      const started = await startQuery(sql);
      const done = await waitForRun(started.id, () => undefined);
      const failed = runErrorMessage(done);
      if (failed) setProblem(failed);
      else setRows(await fetchRows(done));
    } catch (err) {
      setProblem(await apiErrorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.builder.tryHint")}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={running}
          onClick={() => void tryIt()}
          data-testid="dp-builder-try"
        >
          {running ? (
            <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
          ) : (
            <Play className="mr-1.5 size-3.5" aria-hidden />
          )}
          {t("dataProducts.builder.try")}
        </Button>
      </div>
      {problem && (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {rows && <ResultsGrid result={rows} height={320} />}
    </div>
  );
}
