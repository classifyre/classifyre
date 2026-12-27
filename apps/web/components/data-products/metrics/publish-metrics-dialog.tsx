"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Skeleton,
  Textarea,
  ToneBadge,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import { publishMetrics } from "@/lib/product-metrics";
import { mainVersion } from "@/lib/product-versions";
import { ConsumersPanel } from "../consumers-panel";
import {
  PreviousVersionChoice,
  useVersionReads,
  type PreviousChoice,
} from "../version-parts";
import { draftProblems } from "./metric-check";
import { useChangeText, useProblemText } from "./metric-words";
import { useMetricsDraft } from "./use-product-metrics";

/**
 * Turns the draft of the metrics into the next version: what it changes for
 * readers, whether it was checked, and what becomes of the version they use.
 * The tables stay as they are, so it is a release of its own.
 */
export function PublishMetricsDialog({
  product,
  open,
  onOpenChange,
  onPublished,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: () => void;
}) {
  const { t } = useTranslation();
  const reads = useVersionReads();
  const changeText = useChangeText();
  const api = useMetricsDraft(product.id, open);
  const { draft } = api;
  const problemText = useProblemText(draft);
  const [choice, setChoice] = useState<PreviousChoice | "beside" | null>(null);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setChoice(null);
    setSummary("");
    setError(null);
  }, [open]);

  const current = mainVersion(product);
  const next = draft?.next ?? null;
  const major = next?.bump === "major";
  // Another calculation never moves readers by itself (design 2026-12-19).
  const picked = choice ?? (major ? "beside" : "retire");
  const problems = draft ? draftProblems(draft) : [];
  const running = draft?.check?.status === "running";
  const checked =
    draft?.check?.status === "passed" && draft.check.current && !running;
  const without = checked
    ? (draft?.check?.groups ?? []).filter((group) => group.without.length > 0)
    : [];

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(await apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };
  const publish = () =>
    act(async () => {
      await publishMetrics(product.id, {
        draftVersion: draft!.draftVersion,
        changeSummary: summary.trim() || undefined,
        ...(current
          ? {
              makeMain: picked !== "beside",
              previous: picked === "keep" ? "keep" : "retire",
            }
          : {}),
      });
      toast.success(
        t("dataProducts.versions.publishedToast", { version: next!.version }),
      );
      onOpenChange(false);
      onPublished();
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        data-testid="metric-publish-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t("dataProducts.metrics.publish.title")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.metrics.publish.desc")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {!draft && !api.error && (
            <Skeleton className="h-40 w-full rounded-[4px]" />
          )}
          {draft && !next && (
            <p className="text-sm text-muted-foreground">
              {t("dataProducts.metrics.publish.nothing")}
            </p>
          )}
          {next && (
            <>
              <section className="space-y-2">
                <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {t("dataProducts.metrics.publish.whatChanges")}
                  {major && (
                    <ToneBadge tone="changed">
                      {t("dataProducts.metrics.publish.becomes", {
                        version: next.version,
                      })}
                    </ToneBadge>
                  )}
                </h3>
                <ul
                  className="list-disc space-y-1 pl-5 text-sm"
                  data-testid="metric-publish-changes"
                >
                  {next.changes.map((change, index) => (
                    <li key={index}>{changeText(change)}</li>
                  ))}
                </ul>
                <p className="text-sm text-muted-foreground">
                  {major
                    ? t("dataProducts.metrics.publish.major")
                    : t("dataProducts.metrics.publish.becomes", {
                        version: next.version,
                      })}{" "}
                  {major &&
                    picked === "beside" &&
                    current &&
                    t("dataProducts.metrics.publish.stay", {
                      current: current.version,
                    })}
                </p>
              </section>

              {problems.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {t("dataProducts.metrics.publish.problems")}
                  </h3>
                  <ul
                    className="space-y-1.5"
                    data-testid="metric-publish-problems"
                  >
                    {problems.map((problem, index) => (
                      <li
                        key={index}
                        className="flex items-start gap-2 text-sm"
                      >
                        <X
                          className="mt-0.5 size-4 shrink-0 text-destructive"
                          aria-hidden
                        />
                        {problemText(problem)}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!checked && problems.length === 0 && (
                <p className="text-sm">
                  {t("dataProducts.metrics.publish.checkFirst")}
                </p>
              )}
              {without.length > 0 && (
                <p className="text-sm" data-testid="metric-publish-without">
                  {t("dataProducts.metrics.publish.without", {
                    names: without.map((group) => group.name).join(", "),
                  })}
                </p>
              )}

              {current && checked && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {t("dataProducts.versions.choice.title", {
                      current: current.version,
                    })}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {reads(current)}
                  </p>
                  {major && (
                    <ConsumersPanel
                      productId={product.id}
                      enabled={open && product.canManage}
                      compact
                    />
                  )}
                  <PreviousVersionChoice
                    value={picked}
                    onChange={setChoice}
                    current={current.version}
                    next={next.version}
                    withBeside
                  />
                </section>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="metric-version-summary">
                  {t("dataProducts.versions.summaryLabel")}
                </Label>
                <Textarea
                  className="rounded-[4px] border-2 border-border"
                  id="metric-version-summary"
                  rows={2}
                  maxLength={2000}
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                />
              </div>
            </>
          )}
          {(error ?? api.error) && (
            <Alert variant="destructive">
              <AlertDescription>{error ?? api.error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          {next && !checked ? (
            <Button
              disabled={busy || running || (draft?.problems.length ?? 0) > 0}
              onClick={() => void act(api.check)}
              data-testid="metric-publish-check"
            >
              {(busy || running) && (
                <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
              )}
              {running
                ? t("dataProducts.metrics.editor.checking")
                : t("dataProducts.metrics.publish.checkAndPublish")}
            </Button>
          ) : (
            next && (
              <Button
                disabled={busy}
                onClick={() => void publish()}
                data-testid="metric-publish-confirm"
              >
                {busy && (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                )}
                {t("dataProducts.metrics.publish.confirm", {
                  version: next.version,
                })}
              </Button>
            )
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
