"use client";

import * as React from "react";
import { Keyboard } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

/** Everything the notebook does by key, as Jupyter and Databricks do it. */
const GROUPS: {
  title: TranslationKey;
  keys: { keys: string[]; label: TranslationKey; runs?: boolean }[];
}[] = [
  {
    title: "notebook.keys.always",
    keys: [
      { keys: ["mod", "Enter"], label: "notebook.keys.run", runs: true },
      { keys: ["Shift", "Enter"], label: "notebook.keys.runNext", runs: true },
      { keys: ["alt", "Enter"], label: "notebook.keys.runInsert", runs: true },
      { keys: ["mod", "S"], label: "notebook.keys.save" },
      { keys: ["Esc"], label: "notebook.keys.leave" },
    ],
  },
  {
    title: "notebook.keys.selected",
    keys: [
      { keys: ["Enter"], label: "notebook.keys.edit" },
      { keys: ["↑", "↓"], label: "notebook.keys.move" },
      { keys: ["alt", "↑ ↓"], label: "notebook.keys.moveCell" },
      { keys: ["A"], label: "notebook.keys.above" },
      { keys: ["B"], label: "notebook.keys.below" },
      { keys: ["D", "D"], label: "notebook.keys.delete" },
      { keys: ["Z"], label: "notebook.keys.undo" },
      { keys: ["M"], label: "notebook.keys.markdown" },
      { keys: ["Y"], label: "notebook.keys.code" },
      { keys: ["O"], label: "notebook.keys.output" },
      { keys: ["?"], label: "notebook.keys.help" },
    ],
  },
];

export function NotebookShortcuts({
  open,
  onOpenChange,
  runnable,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runnable: boolean;
}) {
  const { t } = useTranslation();
  const [mac, setMac] = React.useState(false);
  React.useEffect(
    () => setMac(/Mac|iPhone|iPad/.test(navigator.userAgent)),
    [],
  );
  const name = (key: string) =>
    key === "mod"
      ? mac
        ? "⌘"
        : "Ctrl"
      : key === "alt"
        ? mac
          ? "⌥"
          : "Alt"
        : key;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        onClick={() => onOpenChange(true)}
        data-testid="notebook-shortcuts"
      >
        <Keyboard className="mr-1.5 size-4" aria-hidden />
        {t("notebook.keys.button")}
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="rounded-[6px] border-2 border-border sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("notebook.keys.title")}</DialogTitle>
            <DialogDescription>{t("notebook.keys.hint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-6 sm:grid-cols-2">
            {GROUPS.map((group) => (
              <section key={group.title} className="space-y-2">
                <h3 className="text-sm font-semibold">{t(group.title)}</h3>
                <dl className="space-y-1.5">
                  {group.keys
                    .filter((entry) => runnable || !entry.runs)
                    .map((entry) => (
                      <div
                        key={entry.label}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <dt className="text-muted-foreground">
                          {t(entry.label)}
                        </dt>
                        <dd className="flex shrink-0 gap-1">
                          {entry.keys.map((key, at) => (
                            <kbd
                              key={at}
                              className="min-w-6 rounded-[4px] border bg-muted px-1.5 py-0.5 text-center font-mono text-[11px]"
                            >
                              {name(key)}
                            </kbd>
                          ))}
                        </dd>
                      </div>
                    ))}
                </dl>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
