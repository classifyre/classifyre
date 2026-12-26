"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { api, type SourceStorageDto } from "@workspace/api-client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Switch,
} from "@workspace/ui/components";
import { LoadFailed } from "@/components/load-failed";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import {
  keepsFiles,
  type StorageSourceType,
} from "@workspace/schemas/storage-sources";

/**
 * On the page of a source Classifyre can write to: what Classifyre keeps in it, and whether people
 * who may query it may keep the results of their workflows there.
 */
export function SourceStorage({
  sourceId,
  type,
}: {
  sourceId: string;
  type: StorageSourceType;
}) {
  const files = keepsFiles(type);
  const { t } = useTranslation();
  const href = useNsPath();
  const canManage = useCan("source.manage");
  const [storage, setStorage] = React.useState<SourceStorageDto | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const [asked, setAsked] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setFailed(false);
    api.storage
      .storageControllerOfSource({ id: sourceId })
      .then((next) => alive && setStorage(next))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [sourceId, asked]);

  const allow = async (enabled: boolean) => {
    setSaving(true);
    try {
      setStorage(
        await api.storage.storageControllerSetWorkflowStorage({
          id: sourceId,
          setWorkflowStorageDto: { enabled },
        }),
      );
    } catch (error) {
      toast.error(await extractApiErrorMessage(error, t("storage.saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  const users = storage
    ? [
        ...storage.workflows.map((one) => ({ ...one, to: "workflows" })),
        ...storage.sources.map((one) => ({ ...one, to: "sources" })),
      ]
    : [];
  // Nothing to say to somebody who can neither see a use nor allow one.
  if (!failed && (!storage || (!canManage && !users.length))) return null;

  return (
    <Card data-testid="source-storage">
      <CardHeader>
        <CardTitle>{t("storage.ofSource")}</CardTitle>
        <CardDescription>
          {t(
            files ? "storage.ofSourceHintFiles" : "storage.ofSourceHintTables",
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {failed && (
          <LoadFailed
            message={t("storage.usesFailed")}
            onRetry={() => setAsked((n) => n + 1)}
          />
        )}
        {storage && !users.length && (
          <p className="text-sm text-muted-foreground">
            {t(files ? "storage.unusedFiles" : "storage.unusedTables")}
          </p>
        )}
        {users.length > 0 && (
          <ul className="divide-y">
            {users.map(({ id, name, container, now, to }) => (
              <li
                key={`${id} ${container}`}
                className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 first:pt-0"
              >
                <Link
                  href={href(`/${to}/${id}`)}
                  className="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline"
                >
                  {name}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {to === "workflows"
                    ? t("storage.usedForResults")
                    : t("storage.usedForUploads")}
                  {" · "}
                  <span className="font-mono">{container}</span>
                  {!now && ` · ${t("storage.earlierOnly")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {storage && canManage && (
          <div className="flex items-start gap-3">
            <Switch
              id="workflow-storage"
              checked={storage.workflowStorage}
              disabled={
                saving || (!!storage.reason && !storage.workflowStorage)
              }
              onCheckedChange={(enabled) => void allow(enabled)}
            />
            <div className="space-y-1">
              <Label htmlFor="workflow-storage">
                {t("storage.allowWorkflows")}
              </Label>
              <p className="text-sm text-muted-foreground">
                {storage.reason ?? t("storage.allowWorkflowsHint")}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
