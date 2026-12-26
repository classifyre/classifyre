"use client";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components";
import { StoragePicker } from "@/components/storage/storage-picker";
import type { StorageChoice } from "@/components/storage/use-storage-choice";
import { useTranslation } from "@/hooks/use-translation";

/** Where a workflow keeps the tables it builds. */
export function WorkflowStorage({
  storage,
  disabled,
}: {
  storage: StorageChoice;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Card data-testid="workflow-storage">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {t("storage.workflows.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("storage.workflows.hint")}
        </p>
      </CardHeader>
      <CardContent>
        <StoragePicker storage={storage} disabled={disabled} />
      </CardContent>
    </Card>
  );
}
