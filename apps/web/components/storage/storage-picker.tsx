"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, FlaskConical } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
} from "@workspace/ui/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { TestConnectionDialog } from "@/components/test-connection-dialog";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { THIS_SERVER, type StorageChoice } from "./use-storage-choice";

/**
 * "Keep files in": an S3 source, a bucket, and a test that writes. The only
 * place where people choose storage, whatever is kept (ia/patterns.md).
 */
export function StoragePicker({
  storage,
  disabled = false,
}: {
  storage: StorageChoice;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canAdd = useCan("source.manage");
  const id = React.useId();
  const { test, source, foreign, here, placeId } = storage;
  if (!storage.options) {
    return storage.failed ? (
      <p className="text-sm text-destructive">{t("storage.loadFailed")}</p>
    ) : null;
  }

  const nothing = !storage.local && !storage.sources.length && !foreign;
  return (
    <div className="space-y-3" data-testid="storage-picker">
      {nothing ? (
        <Alert>
          <AlertDescription className="space-y-2">
            <p>
              {t(
                canAdd
                  ? "storage.none"
                  : storage.options.closed
                    ? "storage.closed"
                    : "storage.askForOne",
              )}
            </p>
            {canAdd && (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="rounded-[4px] border-2"
              >
                {/* Another tab: nothing filled in here is lost. */}
                <Link
                  href={href("/sources/new")}
                  target="_blank"
                  data-testid="storage-add-source"
                >
                  {t("storage.addSource")}
                  <ExternalLink className="ml-1.5 size-3.5" aria-hidden />
                </Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor={`${id}-source`}>{t("storage.source")}</Label>
            <Select
              value={storage.sourceId}
              onValueChange={storage.setSource}
              disabled={disabled || test.isTesting}
            >
              <SelectTrigger
                id={`${id}-source`}
                className="w-full rounded-[4px] border-2 border-border"
                data-testid="storage-source"
              >
                <SelectValue placeholder={t("storage.choose")} />
              </SelectTrigger>
              <SelectContent>
                {storage.local && (
                  <SelectItem value={THIS_SERVER}>
                    {t("storage.thisServer")}
                  </SelectItem>
                )}
                {foreign && (
                  <SelectItem value={foreign.sourceId}>
                    {foreign.sourceName}
                  </SelectItem>
                )}
                {storage.sources.map(({ id: sourceId, name }) => (
                  <SelectItem key={sourceId} value={sourceId}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!here && (
            <>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor={`${id}-bucket`}>{t("storage.bucket")}</Label>
                <Input
                  id={`${id}-bucket`}
                  value={storage.bucket}
                  maxLength={255}
                  spellCheck={false}
                  autoCapitalize="none"
                  disabled={disabled || test.isTesting || !source}
                  className="h-9 rounded-[4px] border-2 border-border"
                  onChange={(event) => storage.setBucket(event.target.value)}
                  data-testid="storage-bucket"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-[4px] border-2"
                disabled={
                  disabled ||
                  test.isTesting ||
                  !source ||
                  Boolean(source.reason) ||
                  !storage.bucket.trim()
                }
                onClick={storage.runTest}
                data-testid="storage-test"
              >
                <FlaskConical className="mr-1.5 size-4" aria-hidden />
                {t(
                  placeId === undefined ? "storage.testAndUse" : "storage.test",
                )}
              </Button>
            </>
          )}
        </div>
      )}

      {!nothing && (
        <div className="space-y-1 text-sm" data-testid="storage-state">
          {here ? (
            <p className="text-muted-foreground">
              {t("storage.thisServerHint")}
            </p>
          ) : source?.reason ? (
            <p className="text-destructive">{source.reason}</p>
          ) : foreign ? (
            <p className="text-muted-foreground">{t("storage.foreign")}</p>
          ) : storage.files !== null ? (
            <p className="flex items-start gap-1.5">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-green-600"
                aria-hidden
              />
              {t(storage.files >= 100 ? "storage.okMany" : "storage.ok", {
                count: storage.files,
              })}
            </p>
          ) : placeId === undefined ? (
            <p className="text-muted-foreground">{t("storage.untested")}</p>
          ) : null}
          {!here && !source?.reason && (
            <p className="text-xs text-muted-foreground">
              {t("storage.outside")}
            </p>
          )}
        </div>
      )}

      <TestConnectionDialog
        {...test.dialog}
        onCancel={test.cancelTest}
        onOpenChange={test.handleOpenChange}
      />
    </div>
  );
}
