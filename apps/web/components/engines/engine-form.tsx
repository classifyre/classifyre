"use client";

import * as React from "react";
import { toast } from "sonner";
import { api } from "@workspace/api-client";
import { SourceForm, type SourceFormHandle } from "@/components/source-form";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { TestConnectionDialog } from "@/components/test-connection-dialog";
import { useSourceConnectionTest } from "@/hooks/use-source-connection-test";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import type { SourceType } from "@/lib/schema-loader";

/** An engine as it is saved: a source without anything that is scanned. */
export interface SavedEngine {
  id: string;
  name: string;
  description?: string | null;
  config?: Record<string, unknown>;
}

/**
 * All there is to set up for an engine that runs the code of workflows
 * (Spark): how to reach it, and a test of that. It is kept as a source, but it
 * holds no data, so nothing of a scan is asked: no detectors, no sampling and
 * no schedule. The same on its own pages and in a workflow (`AddEngine`).
 */
export function EngineForm({
  type,
  engine = null,
  use = false,
  onDone,
  onCancel,
}: {
  type: SourceType;
  /** The one to change; null adds one. */
  engine?: SavedEngine | null;
  /** To be used right away: it is done once the test has passed. */
  use?: boolean;
  onDone: (id: string) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const form = React.useRef<SourceFormHandle | null>(null);
  /** Saved by an earlier try: saving again changes it, never adds a second. */
  const saved = React.useRef<string | null>(engine?.id ?? null);
  const problem = React.useRef<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const { isTesting, dialog, runTest, cancelTest, handleOpenChange } =
    useSourceConnectionTest();
  const busy = saving || isTesting;
  const [given] = React.useState(() =>
    engine
      ? {
          ...engine.config,
          name: engine.name,
          description: engine.description ?? "",
        }
      : undefined,
  );

  const save = async (): Promise<string | null> => {
    const {
      name,
      description,
      type: _type,
      ...settings
    } = form.current?.getValues() ?? {};
    const body = {
      name: String(name),
      description: typeof description === "string" ? description : "",
      config: { type, ...settings },
    };
    setSaving(true);
    problem.current = null;
    try {
      const { id } = saved.current
        ? await api.sources.sourcesControllerUpdateSource({
            id: saved.current,
            updateSourceDto: body,
          })
        : await api.sources.sourcesControllerCreateSource({
            createSourceDto: { ...body, type },
          });
      saved.current = id;
      return id;
    } catch (error) {
      problem.current = await extractApiErrorMessage(
        error,
        t("sources.engine.saveFailed"),
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const complete = async (): Promise<boolean> => {
    const checked = await form.current?.validate();
    if (checked?.isValid) return true;
    toast.error(t("sources.new.incompleteSettings"));
    return false;
  };

  const test = async () => {
    if (!(await complete())) return;
    const passed = await runTest(save, {
      getSaveFailureMessage: () =>
        problem.current ?? t("sources.engine.saveFailed"),
      closeOnSuccess: use,
    });
    if (passed && use) await onDone(passed.id);
  };

  const keep = async () => {
    if (!(await complete())) return;
    const id = await save();
    if (!id) {
      toast.error(problem.current);
      return;
    }
    toast.success(t("sources.saved"));
    await onDone(id);
  };

  return (
    <div className="space-y-4" data-testid="engine-form">
      <SourceForm
        ref={form}
        sourceType={type}
        defaultValues={given}
        onSubmit={() => undefined}
        mode={engine ? "edit" : "create"}
        disabled={busy}
        showActions={false}
      />
      <StickyActionToolbar
        onCancel={onCancel}
        cancelLabel={t("common.cancel")}
        onTest={use ? undefined : () => void test()}
        testLabel={t("forms.testConnection")}
        onSaveAndRun={() => void (use ? test() : keep())}
        saveAndRunLabel={t(use ? "sources.engine.testAndUse" : "common.save")}
        saveAndRunTestId={use ? "engine-test-and-use" : "btn-save-source"}
        isBusy={busy}
      />
      <TestConnectionDialog
        {...dialog}
        onCancel={cancelTest}
        onOpenChange={handleOpenChange}
      />
    </div>
  );
}
