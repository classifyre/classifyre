"use client";

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import type { ExploreOverviewStepDto } from "@workspace/api-client";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";

/** The way down to what is shown; every step but the last goes back to it. */
export function MapTrail({
  steps,
  here,
  onGo,
}: {
  steps: Array<Pick<ExploreOverviewStepDto, "key" | "label">>;
  /** A last step below the map's own: the close-up. */
  here?: string;
  onGo: (at: string | null) => void;
}) {
  const { t } = useTranslation();
  const all: Array<{ key: string | null; label: string }> = [
    { key: null, label: t("assets.discover.root") },
    ...steps.map((s) => ({ key: s.key, label: s.label || t("assets.schemaNone") })),
  ];
  const last = here ? -1 : all.length - 1;
  return (
    <nav aria-label={t("assets.discover.trail")} className="flex min-w-0 flex-wrap items-center gap-1 text-sm" data-testid="map-trail">
      {all.map((step, i) => (
        <Fragment key={step.key ?? "root"}>
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
          <button
            type="button"
            disabled={i === last}
            aria-current={i === last ? "page" : undefined}
            onClick={() => onGo(step.key)}
            className={cn("max-w-[280px] truncate rounded-[3px] px-1 py-0.5", i === last ? "font-bold" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            {step.label}
          </button>
        </Fragment>
      ))}
      {here && (
        <>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate px-1 font-bold" aria-current="page">
            {here}
          </span>
        </>
      )}
    </nav>
  );
}
