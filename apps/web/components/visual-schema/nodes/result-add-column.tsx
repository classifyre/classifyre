"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { ResultEditError, VisualSchemaResultApi } from "../types";

/** Names in a typed or pasted list: one per line or comma separated. */
export function splitColumnNames(text: string): string[] {
  return text
    .split(/[\n\r,;\t]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

/**
 * Where columns are added to the result table: type a name and press Enter,
 * or paste a list. What was typed stays when it is refused, with the reason.
 */
export function ResultAddColumn({
  api,
  autoFocus,
}: {
  api: VisualSchemaResultApi;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const explain = (error: ResultEditError, names: string[]) => {
    const taken = api.rows.map((r) => r.name.toLowerCase());
    const seen = new Set<string>();
    const duplicate =
      names.find((n) => {
        const key = n.toLowerCase();
        const dup = taken.includes(key) || seen.has(key);
        seen.add(key);
        return dup;
      }) ?? names[0] ?? "";
    return t(`visualSchema.result.errors.${error}`, { name: duplicate });
  };

  const add = (names: string[], clear: boolean) => {
    if (names.length === 0) {
      setProblem(t("visualSchema.result.errors.invalid_name"));
      return;
    }
    const error = api.addColumns(names);
    if (error) {
      setProblem(explain(error, names));
      return;
    }
    setProblem(null);
    if (clear) setValue("");
  };

  return (
    <div className="nodrag px-2 py-1.5">
      <label className="flex items-center gap-1.5 rounded-xs border border-dashed border-border bg-background px-2 focus-within:border-foreground">
        <Plus className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (problem) setProblem(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              add(splitColumnNames(value), true);
            } else if (e.key === "Escape") {
              setValue("");
              setProblem(null);
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            const names = splitColumnNames(text);
            if (names.length < 2) return;
            e.preventDefault();
            add(names, false);
          }}
          placeholder={t("visualSchema.result.addPlaceholder")}
          aria-label={t("visualSchema.result.addPlaceholder")}
          aria-invalid={problem ? true : undefined}
          aria-describedby="vs-result-add-hint"
          className="h-7 min-w-0 flex-1 bg-transparent font-mono text-[11px] outline-none placeholder:font-sans placeholder:text-muted-foreground"
          data-testid="vs-result-add"
        />
      </label>
      <p
        id="vs-result-add-hint"
        className={cn(
          "mt-1 text-[10px] leading-snug",
          problem ? "text-destructive" : "sr-only",
        )}
        data-testid={problem ? "vs-result-add-error" : undefined}
        role={problem ? "alert" : undefined}
      >
        {problem ?? t("visualSchema.result.addHint")}
      </p>
    </div>
  );
}
