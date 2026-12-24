"use client";

import * as React from "react";
import { ToneBadge } from "@workspace/ui/components/tone-badge";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { withoutUnchanged, type DiffLine } from "@/lib/line-diff";
import type { Change, VersionDiff } from "@/lib/workflow-versions";

const TONE = { added: "active", changed: "changed", removed: "error" } as const;

function ChangeBadge({ change }: { change: Change }) {
  const { t } = useTranslation();
  return (
    <ToneBadge tone={TONE[change]} className="normal-case">
      {t(`workflows.versions.change.${change}`)}
    </ToneBadge>
  );
}

const LINE = {
  same: "",
  added: "bg-emerald-500/12",
  removed: "bg-destructive/10",
} as const;

/** Lines that went and lines that came, one under the other. */
function Lines({ lines }: { lines: DiffLine[] }) {
  const { t } = useTranslation();
  const shown = React.useMemo(() => withoutUnchanged(lines), [lines]);
  return (
    <div className="overflow-x-auto bg-background">
      <table className="w-full border-collapse font-mono text-xs leading-5">
        <tbody>
          {shown.map((line, at) =>
            line.kind === "gap" ? (
              <tr key={at} className="bg-muted/40 text-muted-foreground">
                <td
                  colSpan={3}
                  className="px-2 text-center font-sans text-[11px]"
                >
                  {t("workflows.versions.gap", { count: line.lines })}
                </td>
              </tr>
            ) : (
              <tr key={at} className={LINE[line.kind]}>
                <td className="w-10 select-none px-2 text-right align-top text-muted-foreground">
                  {line.after ?? line.before}
                </td>
                <td className="w-4 select-none text-center align-top">
                  {line.kind === "added" && (
                    <span aria-label={t("workflows.versions.lineAdded")}>
                      +
                    </span>
                  )}
                  {line.kind === "removed" && (
                    <span aria-label={t("workflows.versions.lineRemoved")}>
                      −
                    </span>
                  )}
                </td>
                <td className="whitespace-pre pr-4">{line.text || " "}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Everything that differs between two versions of a workflow. */
export function WorkflowDiff({ diff }: { diff: VersionDiff }) {
  const { t } = useTranslation();
  if (!diff.cells.length && !diff.parts.length && !diff.reordered) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("workflows.versions.same")}
      </p>
    );
  }
  return (
    <div className="space-y-3" data-testid="workflow-diff">
      {diff.parts.length > 0 && (
        <ul className="divide-y rounded-[4px] border bg-card">
          {diff.parts.map((part) => (
            <li
              key={`${part.what}:${part.name ?? ""}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs"
            >
              <ChangeBadge change={part.change} />
              <span className="font-medium">
                {t(`workflows.versions.what.${part.what}`)}
              </span>
              {part.name && <span className="font-mono">{part.name}</span>}
              {part.before && (
                <del className="min-w-0 break-words text-muted-foreground">
                  {part.before}
                </del>
              )}
              {part.after && (
                <ins className="min-w-0 break-words no-underline">
                  {part.after}
                </ins>
              )}
            </li>
          ))}
        </ul>
      )}
      {diff.reordered && (
        <p className="text-xs text-muted-foreground">
          {t("workflows.versions.reordered")}
        </p>
      )}
      {diff.cells.map((cell) => (
        <section
          key={cell.id}
          className="overflow-hidden rounded-[4px] border bg-card"
          data-testid={`diff-cell-${cell.id}`}
        >
          <header className="flex items-center gap-2 border-b px-3 py-1.5 text-xs">
            <ChangeBadge change={cell.change} />
            <h4
              className={cn(
                "min-w-0 flex-1 truncate",
                cell.type === "code" && "font-mono",
              )}
            >
              {cell.title ?? t("notebook.emptyCell")}
            </h4>
            <span className="shrink-0 font-mono text-muted-foreground">
              +{cell.added} −{cell.removed}
            </span>
          </header>
          {cell.lines.length > 0 && <Lines lines={cell.lines} />}
        </section>
      ))}
    </div>
  );
}
