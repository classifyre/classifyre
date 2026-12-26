"use client";

import * as React from "react";
import { useStore } from "zustand";
import { Braces, RefreshCw } from "lucide-react";
import {
  VISUAL_QUERY_MAX_TABLES,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import type { WorkflowOutputDto } from "@workspace/api-client";
import { Button, Skeleton } from "@workspace/ui/components";
import {
  createQuerySchemaStore,
  type QuerySchemaStoreApi,
} from "@/components/data-query/query-schema-store";
import {
  QuerySchemaHistoryBar,
  useQuerySchemaAdapter,
} from "@/components/data-query/use-query-schema-adapter";
import type { DescribedColumn } from "@/components/visual-schema/lib/result-spec";
import { VisualSchemaWorkspace } from "@/components/visual-schema/visual-schema-workspace";
import type { VisualSchemaAiAsk } from "@/components/visual-schema/types";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import type { EmbeddedAssistantSession } from "@/components/embedded-assistant/use-embedded-assistant";
import { canvasQuestion } from "@/lib/assistant-canvas";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalog } from "@/lib/data-query";
import { designOf, withDesign } from "@/lib/workflow-design";

/**
 * Where a workflow's output is drawn: its tables, their links and, for whoever
 * wants it, the columns a run has to deliver. The same canvas as a Data
 * Product's, beside the code it writes.
 */
export function WorkflowCanvas({
  output,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  canEdit,
  code,
  ownCode,
  onReplaceCode,
  written,
  chat,
  header,
  onChange,
}: {
  output: WorkflowOutputDto;
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  canEdit: boolean;
  /** What the canvas writes into the notebook; null without tables. */
  code: string | null;
  /** The notebook has something else for this output. */
  ownCode: boolean;
  onReplaceCode?: () => void;
  /** The columns the last run or test wrote. */
  written?: readonly DescribedColumn[] | null;
  /** Finds tables, links them and sets the columns when asked. */
  chat: EmbeddedAssistantSession;
  header: React.ReactNode;
  onChange: (output: WorkflowOutputDto) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex h-[min(78vh,820px)] min-h-[480px] flex-col overflow-hidden border-t-2 border-border"
      data-testid="workflow-canvas"
    >
      {header}
      <div className="min-h-0 flex-1">
        {catalog ? (
          <Canvas
            output={output}
            catalog={catalog}
            onRefreshCatalog={onRefreshCatalog}
            canEdit={canEdit}
            code={code}
            ownCode={ownCode}
            onReplaceCode={onReplaceCode}
            written={written}
            chat={chat}
            onChange={onChange}
          />
        ) : catalogFailed ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm">
            {t("workflows.catalogFailed")}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-[4px] border-2"
              onClick={onRefreshCatalog}
            >
              <RefreshCw className="mr-1.5 size-4" aria-hidden />
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          <Skeleton className="h-full w-full rounded-none" />
        )}
      </div>
    </div>
  );
}

function Canvas({
  output,
  catalog,
  onRefreshCatalog,
  canEdit,
  code,
  ownCode,
  onReplaceCode,
  written,
  chat,
  onChange,
}: Omit<
  React.ComponentProps<typeof WorkflowCanvas>,
  "catalog" | "catalogFailed" | "header"
> & { catalog: QueryCatalog }) {
  const { t } = useTranslation();
  const [store] = React.useState<QuerySchemaStoreApi>(() =>
    createQuerySchemaStore({
      initialCatalog: catalog,
      initialSpec: designOf(output),
      maxTables: VISUAL_QUERY_MAX_TABLES,
      // A table the person cannot see now is not theirs to take off.
      prune: false,
    }),
  );
  const drawn = React.useRef<VisualQuerySpec>(store.getState().spec);
  const latest = React.useRef({ output, onChange });
  latest.current = { output, onChange };

  React.useEffect(
    () =>
      store.subscribe((state) => {
        if (state.spec === drawn.current) return;
        drawn.current = state.spec;
        const { output, onChange } = latest.current;
        onChange(withDesign(output, state.spec));
      }),
    [store],
  );
  // Changed elsewhere: by the chat, a restored version or another session.
  const { design, columns } = output;
  React.useLayoutEffect(() => {
    const own = withDesign({ name: "" }, drawn.current);
    if (own.design === design) return;
    const next = designOf(latest.current.output);
    if (JSON.stringify(next) === JSON.stringify(designOf(own))) return;
    drawn.current = next;
    store.getState().applySpec(next, true);
    drawn.current = store.getState().spec;
  }, [design, columns, store]);
  React.useEffect(() => {
    if (store.getState().catalog !== catalog) {
      store.getState().setCatalog(catalog);
    }
  }, [catalog, store]);

  // Three panels side by side leave no canvas on a small screen.
  const [narrow] = React.useState(
    () => window.matchMedia("(max-width: 1023px)").matches,
  );
  const hasTables = useStore(store, (state) => state.spec.tables.length > 0);
  const adapter = useQuerySchemaAdapter(store, catalog, {
    canEdit,
    maxTables: VISUAL_QUERY_MAX_TABLES,
    onRefreshCatalog,
    result: {
      mode: "promise",
      described: written,
      // Code of one's own on no tables: the rows are what it wrote.
      writtenInSql: !hasTables && Boolean(written?.length),
    },
  });

  const askChat = chat.ask;
  const askFromCanvas = React.useCallback(
    (ask: VisualSchemaAiAsk) =>
      askChat(
        canvasQuestion(ask, t, "embeddedAssistant.workflowTable.aboutTable"),
      ),
    [askChat, t],
  );

  return (
    <VisualSchemaWorkspace
      adapter={adapter}
      extensions={{
        resultColumnNote: t("workflows.canvas.columnNote"),
        topLeftSlot: canEdit ? (
          <QuerySchemaHistoryBar adapter={adapter} />
        ) : undefined,
        defaultRightTab: "code",
        inspectorClosed: narrow,
        ai: canEdit
          ? {
              launcher: <EmbeddedAssistantLauncher session={chat} />,
              overlay: (
                <EmbeddedAssistantOverlay
                  session={chat}
                  placeholder={t("embeddedAssistant.dataProduct.placeholder")}
                />
              ),
              ask: askFromCanvas,
              busy: chat.working !== null || chat.block !== null,
            }
          : undefined,
        rightTabs: [
          {
            value: "code",
            label: t("workflows.canvas.code"),
            icon: <Braces className="size-3.5" aria-hidden />,
            testId: "workflow-canvas-tab-code",
            content: (
              <CodeTab
                code={code}
                ownCode={ownCode}
                onReplace={canEdit ? onReplaceCode : undefined}
              />
            ),
          },
        ],
      }}
    />
  );
}

/** The cell the canvas writes, and whether the notebook still follows it. */
function CodeTab({
  code,
  ownCode,
  onReplace,
}: {
  code: string | null;
  ownCode: boolean;
  onReplace?: () => void;
}) {
  const { t } = useTranslation();
  if (code === null) {
    return (
      <p className="p-3 text-sm text-muted-foreground">
        {t("workflows.canvas.noTables")}
      </p>
    );
  }
  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <div className="space-y-2 text-xs text-muted-foreground">
        <p data-testid="workflow-canvas-state">
          {t(ownCode ? "workflows.canvas.edited" : "workflows.canvas.follows")}
        </p>
        {ownCode && onReplace && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 rounded-[4px] border-2 text-xs"
            onClick={onReplace}
            data-testid="workflow-canvas-replace"
          >
            {t("workflows.canvas.replace")}
          </Button>
        )}
      </div>
      <pre
        className="min-h-0 flex-1 overflow-auto rounded-[4px] border bg-muted/35 p-2.5 font-mono text-xs leading-relaxed"
        data-testid="workflow-canvas-code"
        tabIndex={0}
      >
        {code}
      </pre>
    </div>
  );
}
