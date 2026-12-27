"use client";

import { TickedText } from "@/components/ticked-text";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  ToneBadge,
} from "@workspace/ui/components";
import { ConsumersPanel } from "./consumers-panel";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  fetchNextVersion,
  publishDataProductVersion,
  type DataProductDto,
  type NextVersionDto,
  type NextVersionPortDto,
} from "@/lib/data-products";
import { mainVersion } from "@/lib/product-versions";
import {
  PreviousVersionChoice,
  useVersionReads,
  type PreviousChoice,
} from "./version-parts";

/** What readers of a port will notice. */
function PortChanges({ port }: { port: NextVersionPortDto }) {
  const { t } = useTranslation();
  if (port.problems.length > 0) {
    return (
      <span className="text-destructive">
        <TickedText text={port.problems.join(" ")} />
      </span>
    );
  }
  if (port.waitingFor.length > 0) {
    return (
      <span>
        {t("dataProducts.versions.waitingFor", {
          tables: port.waitingFor.join(", "),
        })}
      </span>
    );
  }
  if (port.isNew) return <span>{t("dataProducts.versions.newPort")}</span>;
  const { removedColumns, typeChangedColumns, addedColumns } = port.changes ?? {
    removedColumns: [],
    typeChangedColumns: [],
    addedColumns: [],
  };
  const lines = [
    removedColumns.length > 0 &&
      t("dataProducts.versions.removedColumns", {
        columns: removedColumns.join(", "),
      }),
    typeChangedColumns.length > 0 &&
      t("dataProducts.versions.retypedColumns", {
        columns: typeChangedColumns
          .map((column) => `${column.name} (${column.from} → ${column.to})`)
          .join(", "),
      }),
    addedColumns.length > 0 &&
      t("dataProducts.versions.addedColumns", {
        columns: addedColumns.join(", "),
      }),
  ].filter((line): line is string => Boolean(line));
  return (
    <span className={port.changes?.breaking ? "text-destructive" : undefined}>
      {lines.length > 0
        ? lines.join(" ")
        : t("dataProducts.versions.sameColumns")}
    </span>
  );
}

/**
 * Turns the drafts into the next version: what it changes for readers, and
 * what becomes of the version they read now.
 */
export function PublishVersionDialog({
  product,
  portIds,
  open,
  onOpenChange,
  onPublished,
}: {
  product: DataProductDto;
  /** Picked at first; every changed port when left out. */
  portIds?: readonly string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: (updated: DataProductDto, published: boolean) => void;
}) {
  const { t } = useTranslation();
  const reads = useVersionReads();
  const [next, setNext] = useState<NextVersionDto | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [choice, setChoice] = useState<PreviousChoice | "beside">("retire");
  // Picked by hand: the default no longer follows what is breaking.
  const [touched, setTouched] = useState(false);
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dropBroken, setDropBroken] = useState(false);

  const wanted = portIds?.join();
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setNext(null);
    setError(null);
    setChoice("retire");
    setTouched(false);
    setSummary("");
    setDropBroken(false);
    fetchNextVersion(product.id)
      .then((result) => {
        if (!alive) return;
        setNext(result);
        setPicked(
          result.ports
            .filter(
              (port) =>
                port.problems.length === 0 &&
                (wanted === undefined || wanted.split(",").includes(port.id)),
            )
            .map((port) => port.id),
        );
      })
      .catch(async (err) => {
        const message = await apiErrorMessage(err);
        if (alive) setError(message);
      });
    return () => {
      alive = false;
    };
  }, [open, product.id, wanted]);

  const current = mainVersion(product);
  const ports = next?.ports.filter((port) => picked.includes(port.id)) ?? [];
  const waiting = ports.some((port) => port.waitingFor.length > 0);
  const breaking = ports.some((port) => port.changes?.breaking);
  // A breaking version never moves readers by itself: it is served beside
  // the main one until the owner makes it main (design 2026-12-19).
  useEffect(() => {
    if (!touched) setChoice(breaking ? "beside" : "retire");
  }, [breaking, touched]);
  /** The number depends on what is in it: only a breaking port makes it major. */
  const number =
    next && (!next.breaking || ports.some((port) => port.changes?.breaking))
      ? next.version
      : null;

  // Metrics that a changed port breaks cannot come along. Leaving them out is
  // the owner's decision, so it is asked for by name.
  const brokenMetrics = next?.brokenMetrics ?? [];
  const brokenLinks = next?.brokenLinks ?? [];
  const breaks = breaking && brokenMetrics.length + brokenLinks.length > 0;

  const publish = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await publishDataProductVersion(product.id, {
        portIds: picked,
        changeSummary: summary.trim() || undefined,
        ...(breaks && dropBroken ? { metrics: "drop_broken" as const } : {}),
        ...(current
          ? {
              makeMain: choice !== "beside",
              previous: choice === "keep" ? "keep" : "retire",
            }
          : {}),
      });
      if (result.published) {
        toast.success(
          t("dataProducts.versions.publishedToast", {
            version:
              result.product.versions[0]?.version ??
              result.product.currentVersion,
          }),
        );
      } else {
        toast.info(
          t("dataProducts.builder.waitingToast", {
            tables: result.waitingFor.join(", "),
          }),
        );
      }
      onOpenChange(false);
      onPublished(result.product, result.published);
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        data-testid="dp-publish-version-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {number
              ? t("dataProducts.versions.publishTitle", { version: number })
              : t("dataProducts.versions.publishTitleOpen")}
          </DialogTitle>
          <DialogDescription>
            {t("dataProducts.versions.publishDesc")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {!next && !error && (
            <Skeleton className="h-40 w-full rounded-[4px]" />
          )}
          {next && next.ports.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t("dataProducts.versions.nothingChanged")}
            </p>
          )}
          {next && next.ports.length > 0 && (
            <>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead>{t("dataProducts.versions.port")}</TableHead>
                    <TableHead>
                      {t("dataProducts.versions.forReaders")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {next.ports.map((port) => (
                    <TableRow
                      key={port.id}
                      data-testid={`dp-next-port-${port.portName}`}
                    >
                      <TableCell>
                        <Checkbox
                          checked={picked.includes(port.id)}
                          disabled={port.problems.length > 0}
                          onCheckedChange={(checked) =>
                            setPicked((now) =>
                              checked === true
                                ? [...now, port.id]
                                : now.filter((id) => id !== port.id),
                            )
                          }
                          aria-label={port.portName}
                        />
                      </TableCell>
                      <TableCell className="font-mono font-semibold">
                        {port.portName}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <PortChanges port={port} />
                        {port.changes?.breaking && (
                          <ToneBadge tone="error" className="ml-2">
                            {t("dataProducts.versions.breaking")}
                          </ToneBadge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {breaks && (
                <section
                  className="space-y-2 rounded-[4px] border-2 border-border p-3 text-sm"
                  data-testid="dp-broken-metrics"
                >
                  {brokenMetrics.length > 0 && (
                    <p>
                      {t("dataProducts.metrics.broken.title", {
                        names: brokenMetrics
                          .map((metric) => metric.label)
                          .join(", "),
                      })}
                    </p>
                  )}
                  {brokenLinks.length > 0 && (
                    <p>
                      {t("dataProducts.metrics.broken.links", {
                        count: brokenLinks.length,
                      })}
                    </p>
                  )}
                  <label className="flex items-center gap-2 font-medium">
                    <Checkbox
                      checked={dropBroken}
                      onCheckedChange={(on) => setDropBroken(on === true)}
                      data-testid="dp-drop-broken"
                    />
                    {t("dataProducts.metrics.broken.accept")}
                  </label>
                </section>
              )}

              {current && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {t("dataProducts.versions.choice.title", {
                      current: current.version,
                    })}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {reads(current)}
                  </p>
                  {breaking && (
                    <>
                      <p
                        className="text-xs text-[var(--cb-amber)]"
                        data-testid="dp-breaking-beside-note"
                      >
                        {t("dataProducts.versions.breakingBeside")}
                      </p>
                      <ConsumersPanel
                        productId={product.id}
                        enabled={open && product.canManage}
                        compact
                      />
                    </>
                  )}
                  <PreviousVersionChoice
                    value={choice}
                    onChange={(next) => {
                      setTouched(true);
                      setChoice(next);
                    }}
                    current={current.version}
                    next={number ?? t("dataProducts.versions.theNext")}
                    withBeside
                  />
                </section>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="dp-version-summary">
                  {t("dataProducts.versions.summaryLabel")}
                </Label>
                <Textarea
                  id="dp-version-summary"
                  rows={2}
                  maxLength={2000}
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  placeholder={t("dataProducts.versions.summaryPlaceholder")}
                />
              </div>
            </>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={saving || ports.length === 0 || (breaks && !dropBroken)}
            onClick={() => void publish()}
            data-testid="dp-publish-version-confirm"
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {waiting
              ? t("dataProducts.versions.askOwners")
              : number
                ? t("dataProducts.versions.publishNumber", { version: number })
                : t("dataProducts.versions.publishButton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
