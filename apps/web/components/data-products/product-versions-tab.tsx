"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Archive,
  CircleCheck,
  Ellipsis,
  Eye,
  History,
  Link2,
  Loader2,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { DayBars } from "@/components/governance/day-bars";
import { panelHeadingClass } from "@/components/panel-card";
import { ConsumersPanel } from "./consumers-panel";
import { useTranslation } from "@/hooks/use-translation";
import { DRAFT_VERSION, editPath } from "@/lib/data-product-paths";
import {
  apiErrorMessage,
  makeMainVersion,
  retireVersion,
  serveVersion,
  type DataProductDto,
  type DataProductVersionDto,
} from "@/lib/data-products";
import { formatDate, formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";
import { changedPorts, mainVersion } from "@/lib/product-versions";
import { useChangeText } from "./metrics/metric-words";
import {
  PreviousVersionChoice,
  VersionStateBadge,
  useVersionReads,
  type PreviousChoice,
} from "./version-parts";
import { VersionSheet } from "./version-sheet";

type Asking = { what: "main" | "retire"; version: DataProductVersionDto };

/**
 * Every version of a product in one table: the next one, which is still a
 * draft, then what was published, how much each is read, and which of them is
 * the one `products.<slug>.<port>` gives.
 */
export function ProductVersionsTab({
  product,
  openVersion,
  onOpenVersion,
  onPublish,
  onUpdated,
  canViewActivity,
}: {
  product: DataProductDto;
  /** The version whose details are open, as the URL names it. */
  openVersion: string | null;
  onOpenVersion: (version: string | null) => void;
  onPublish: () => void;
  onUpdated: (updated: DataProductDto) => void;
  canViewActivity: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const reads = useVersionReads();
  const metricChange = useChangeText();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [previous, setPrevious] = useState<PreviousChoice>("retire");
  const [busy, setBusy] = useState(false);

  const changed = changedPorts(product);
  const main = mainVersion(product);
  const editable =
    product.canEdit &&
    product.lifecycleStatus !== "retired" &&
    product.lifecycleStatus !== "proposed";

  const run = async (work: () => Promise<DataProductDto>, done: string) => {
    setBusy(true);
    try {
      onUpdated(await work());
      toast.success(done);
      setAsking(null);
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const keep = (version: DataProductVersionDto) =>
    run(
      () => serveVersion(product.id, version.id),
      t("dataProducts.versions.keptToast", { version: version.version }),
    );
  const ask = (what: Asking["what"], version: DataProductVersionDto) => {
    setPrevious("retire");
    setAsking({ what, version });
  };

  return (
    <div className="space-y-4" data-testid="dp-versions">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className={panelHeadingClass}>
            {t("dataProducts.versions.title")}
          </h2>
          <p className="max-w-[75ch] text-sm text-muted-foreground">
            {main
              ? t("dataProducts.versions.intro", { version: main.version })
              : t("dataProducts.versions.introNone")}
          </p>
        </div>
        {editable && changed.length > 0 && (
          <Button
            size="sm"
            onClick={onPublish}
            data-testid="dp-publish-version-btn"
          >
            <History className="mr-1.5 size-4" aria-hidden />
            {t("dataProducts.versions.publishButton")}
          </Button>
        )}
      </div>

      {changed.length === 0 && product.versions.length === 0 ? (
        <p className="rounded-[4px] border-2 border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {t("dataProducts.versions.empty")}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dataProducts.versions.version")}</TableHead>
              <TableHead>{t("dataProducts.versions.whatChanged")}</TableHead>
              <TableHead>{t("dataProducts.versions.published")}</TableHead>
              <TableHead>
                {t("dataProducts.versions.readsDays", {
                  days: product.usage.days,
                })}
              </TableHead>
              <TableHead>{t("dataProducts.versions.lastRead")}</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">
                  {t("dataProducts.versions.actions")}
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changed.length > 0 && (
              <TableRow
                className="bg-muted/40"
                data-testid="dp-version-row-draft"
              >
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenVersion(DRAFT_VERSION)}
                      className="cursor-pointer text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {t("dataProducts.versions.next")}
                    </button>
                    <VersionStateBadge state="draft" />
                  </div>
                </TableCell>
                <TableCell className="min-w-56 whitespace-normal">
                  {t("dataProducts.versions.unpublishedIn", {
                    ports: changed.map((port) => port.portName).join(", "),
                  })}
                </TableCell>
                <TableCell
                  colSpan={3}
                  className="whitespace-normal text-xs text-muted-foreground"
                >
                  {main
                    ? t("dataProducts.versions.notYet", {
                        version: main.version,
                      })
                    : t("dataProducts.versions.notYetFirst")}
                </TableCell>
                <TableCell>
                  {editable && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      asChild
                    >
                      <Link
                        href={href(editPath(product, changed[0]))}
                        aria-label={t("dataProducts.versions.editDraft")}
                        title={t("dataProducts.versions.editDraft")}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Link>
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )}

            {product.versions.map((version) => {
              const isMain = version.state === "main";
              return (
                <TableRow
                  key={version.id}
                  data-testid={`dp-version-row-${version.version}`}
                >
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenVersion(version.version)}
                        className="cursor-pointer font-mono text-sm font-semibold underline-offset-4 hover:underline"
                        data-testid={`dp-version-open-${version.version}`}
                      >
                        v{version.version}
                      </button>
                      <VersionStateBadge state={version.state} />
                    </div>
                  </TableCell>
                  <TableCell className="min-w-56 whitespace-normal">
                    {version.changeSummary ||
                      version.metricChanges
                        .slice(0, 3)
                        .map(metricChange)
                        .join(" ") || (
                        <span className="text-muted-foreground">
                          {t("dataProducts.versions.noSummary")}
                        </span>
                      )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <time
                      dateTime={new Date(version.publishedAt).toISOString()}
                      title={formatDate(version.publishedAt)}
                    >
                      {formatRelative(version.publishedAt)}
                    </time>
                    {version.publishedBy && (
                      <div className="text-muted-foreground">
                        {version.publishedBy.name}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-end gap-3">
                      <span>
                        <span className="text-sm font-semibold tabular-nums">
                          {version.usage.reads}
                        </span>
                        <span className="block text-muted-foreground">
                          {t("dataProducts.versions.people", {
                            count: version.usage.readers,
                          })}
                        </span>
                      </span>
                      {version.usage.reads > 0 && (
                        <DayBars
                          className="h-7 w-24"
                          label={reads(version)}
                          days={version.usage.perDay.map((value) => ({
                            value,
                          }))}
                        />
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    {version.lastReadAt ? (
                      <time
                        dateTime={new Date(version.lastReadAt).toISOString()}
                        title={formatDate(version.lastReadAt)}
                      >
                        {formatRelative(version.lastReadAt)}
                      </time>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("dataProducts.versions.never")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          disabled={busy}
                          aria-label={t("dataProducts.versions.actionsFor", {
                            version: version.version,
                          })}
                          data-testid={`dp-version-menu-${version.version}`}
                        >
                          <Ellipsis className="size-4" aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => onOpenVersion(version.version)}
                        >
                          <Eye className="size-4" aria-hidden />
                          {t("dataProducts.versions.see")}
                        </DropdownMenuItem>
                        {editable && !isMain && (
                          <DropdownMenuItem
                            disabled={!version.canServe}
                            onSelect={() => ask("main", version)}
                            data-testid="dp-version-make-main"
                          >
                            <CircleCheck className="size-4" aria-hidden />
                            {t("dataProducts.versions.makeMain")}
                          </DropdownMenuItem>
                        )}
                        {editable && version.state === "retired" && (
                          <DropdownMenuItem
                            disabled={!version.canServe}
                            onSelect={() => void keep(version)}
                            data-testid="dp-version-serve"
                          >
                            <Link2 className="size-4" aria-hidden />
                            {t("dataProducts.versions.serve")}
                          </DropdownMenuItem>
                        )}
                        {editable && version.state === "available" && (
                          <DropdownMenuItem
                            onSelect={() => ask("retire", version)}
                            data-testid="dp-version-retire"
                          >
                            <Archive className="size-4" aria-hidden />
                            {t("dataProducts.versions.retire")}
                          </DropdownMenuItem>
                        )}
                        {editable && !isMain && !version.canServe && (
                          <p className="max-w-60 px-2 py-1.5 text-xs text-muted-foreground">
                            {t("dataProducts.versions.sqlNotKept")}
                          </p>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <VersionSheet
        product={product}
        openVersion={openVersion}
        onClose={() => onOpenVersion(null)}
        canViewActivity={canViewActivity}
      />

      <Dialog
        open={asking?.what === "main"}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <DialogContent
          className="sm:max-w-xl"
          data-testid="dp-make-main-dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {t("dataProducts.versions.makeMainTitle", {
                version: asking?.version.version ?? "",
              })}
            </DialogTitle>
            <DialogDescription>
              {t("dataProducts.versions.makeMainDesc", {
                version: asking?.version.version ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          {main && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{reads(main)}</p>
              <PreviousVersionChoice
                value={previous}
                onChange={setPrevious}
                current={main.version}
                next={asking?.version.version ?? ""}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy}
              data-testid="dp-make-main-confirm"
              onClick={() =>
                asking &&
                void run(
                  () =>
                    makeMainVersion(product.id, asking.version.id, {
                      previous,
                    }),
                  t("dataProducts.versions.mainToast", {
                    version: asking.version.version,
                  }),
                )
              }
            >
              {busy && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              {t("dataProducts.versions.makeMainConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={asking?.what === "retire"}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("dataProducts.versions.retireTitle", {
                version: asking?.version.version ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking && reads(asking.version)}{" "}
              {t("dataProducts.versions.retireDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="dp-version-retire-confirm"
              onClick={() =>
                asking &&
                void run(
                  () => retireVersion(product.id, asking.version.id),
                  t("dataProducts.versions.retiredToast", {
                    version: asking.version.version,
                  }),
                )
              }
            >
              {t("dataProducts.versions.retire")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {product.canManage && product.lifecycleStatus !== "proposed" && (
        <ConsumersPanel productId={product.id} />
      )}
    </div>
  );
}
