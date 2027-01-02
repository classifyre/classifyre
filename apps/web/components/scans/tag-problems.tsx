"use client";

import type { RunnerDto } from "@workspace/api-client";
import { AlertCircle, Info } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";

type TagProblem = NonNullable<RunnerDto["tagProblems"]>[number];

/** A person decided, as they should: worth knowing, nothing to repair. */
const isNote = ({ reason }: TagProblem) =>
  reason === "person_set" || reason === "person_removed";

/** Tags this scan skipped, each once with how often and where. */
export function TagProblems({
  problems,
}: {
  problems: RunnerDto["tagProblems"];
}) {
  const { t } = useTranslation();
  const notes = problems?.filter(isNote) ?? [];
  const wrong = problems?.filter((problem) => !isNote(problem)) ?? [];
  return (
    <>
      {wrong.length > 0 && (
        <div
          className="flex gap-3 border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/20"
          data-testid="scan-tag-problems"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="min-w-0 space-y-2 text-amber-900 dark:text-amber-200">
            <p className="font-semibold">{t("scans.tags.title")}</p>
            <ProblemList problems={wrong} />
          </div>
        </div>
      )}
      {notes.length > 0 && (
        <div
          className="flex gap-3 border-l-4 border-border bg-muted/40 px-4 py-3 text-sm"
          data-testid="scan-tag-notes"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-2">
            <p className="font-semibold">{t("scans.tags.notesTitle")}</p>
            <ProblemList problems={notes} />
          </div>
        </div>
      )}
    </>
  );
}

function ProblemList({ problems }: { problems: TagProblem[] }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2">
      {problems.map((problem) => {
        const { reason, tag, count, names = [], got = [], hint } = problem;
        const shown = names.join(", ") + (count > names.length ? " …" : "");
        return (
          <li key={`${reason} ${tag}`} className="break-words">
            {t(
              reason === "value" && !got.length
                ? "scans.tags.reason.value_hidden"
                : `scans.tags.reason.${reason}`,
              {
                tag: tag ?? "",
                got: got.join(", "),
                count: count.toLocaleString(),
              },
            )}
            {hint && ` ${t("scans.tags.hint", { hint })}`}
            {reason !== "more" && (
              <span className="block text-xs opacity-80">
                {t(
                  reason === "unsaved"
                    ? "scans.tags.countTags"
                    : "scans.tags.countAssets",
                  { count: count.toLocaleString() },
                )}
                {names.length > 0 && ` · ${shown}`}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
