"use client";

import { Alert, AlertDescription, Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

/** What could not be loaded, and another try (`ia/patterns.md`, "Failed"). */
export function LoadFailed({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Alert variant="destructive" data-testid="load-failed">
      <AlertDescription className="flex flex-wrap items-center gap-3">
        {message}
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
