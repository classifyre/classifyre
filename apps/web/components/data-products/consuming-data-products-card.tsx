"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, CheckCircle2, Package, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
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
import { PanelCard, microLabelClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import {
  apiErrorMessage,
  blockDataProductInput,
  unblockDataProductInput,
  useDataProductUses,
  useInputConsents,
  type ConsumingDataProductUseDto,
} from "@/lib/data-products";
import { ConsentRequestList } from "./input-consent";

/**
 * Mounted on upstream Table and Source Governance tabs (Access step):
 * shows every Data Product & Output Port declaring this table/source as an
 * Input Port, with 30-day read counts and 1-click upstream owner Block/Unblock.
 */
export function ConsumingDataProductsCard({
  scopeType,
  scopeId,
}: {
  scopeType: "asset" | "source";
  scopeId: string;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const { data: uses, loading, reload, setData } = useDataProductUses(
    scopeType,
    scopeId,
  );
  const { data: consents, reload: reloadConsents } = useInputConsents(
    scopeType,
    scopeId,
  );
  const [blocking, setBlocking] = useState<ConsumingDataProductUseDto | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleConfirmBlock = async () => {
    if (!blocking) return;
    setBusyId(blocking.inputPortId);
    try {
      const updated = await blockDataProductInput(blocking.dataProductId, {
        scopeType,
        scopeId,
        reason: reason.trim() || undefined,
      });
      setData(updated);
      toast.success(
        t("dataProducts.uses.blockedToast", { name: blocking.sqlName }),
      );
      setBlocking(null);
      setReason("");
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleUnblock = async (use: ConsumingDataProductUseDto) => {
    setBusyId(use.inputPortId);
    try {
      const updated = await unblockDataProductInput(
        use.dataProductId,
        use.inputPortId,
      );
      setData(updated);
      toast.success(
        t("dataProducts.uses.unblockedToast", { name: use.sqlName }),
      );
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PanelCard data-testid="consuming-data-products-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={microLabelClass}>
            {t("dataProducts.uses.kicker")}
          </p>
          <h3 className="mt-1 flex items-center gap-2 font-serif text-base font-black uppercase tracking-[0.06em]">
            <Package className="size-4" aria-hidden />
            {t("dataProducts.uses.title")}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("dataProducts.uses.subtitle")}
          </p>
        </div>
      </div>

      {consents.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className={microLabelClass}>{t("dataProducts.consent.title")}</p>
          <ConsentRequestList
            requests={consents}
            onDecided={() => {
              reloadConsents();
              reload();
            }}
          />
        </div>
      )}

      {loading ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : uses.length === 0 ? (
        <p className="mt-4 rounded-[6px] border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
          {t("dataProducts.uses.empty")}
        </p>
      ) : (
        <div className="mt-4 divide-y divide-border rounded-[6px] border-2 border-border">
          {uses.map((use) => (
            <div
              key={`${use.outputPortId}:${use.inputPortId}`}
              className="flex flex-wrap items-center justify-between gap-3 p-3"
              data-testid={`consuming-dp-row-${use.outputPortId}`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={href(`/data-products/${use.dataProductId}`)}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    {use.dataProductName}
                  </Link>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                    {use.sqlName}
                  </code>
                  {use.blocked ? (
                    <ToneBadge tone="error">
                      <Ban className="mr-1 inline h-3 w-3" aria-hidden />
                      {t("dataProducts.health.blocked")}
                    </ToneBadge>
                  ) : (
                    <ToneBadge tone="done">
                      <CheckCircle2 className="mr-1 inline h-3 w-3" aria-hidden />
                      {t("dataProducts.uses.active")}
                    </ToneBadge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("dataProducts.uses.meta", {
                    owner: use.owner.name,
                    group: use.owningGroup?.name ?? "—",
                    reads: use.reads30d.toLocaleString(),
                  })}
                </p>
                {use.blocked && use.blockedReason && (
                  <p className="text-xs text-destructive">
                    {t("dataProducts.uses.reasonPrefix")} {use.blockedReason}
                  </p>
                )}
              </div>

              {use.canBlock && (
                <div className="shrink-0">
                  {use.blocked ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === use.inputPortId}
                      onClick={() => handleUnblock(use)}
                      data-testid={`unblock-dp-${use.outputPortId}`}
                    >
                      {t("dataProducts.uses.unblock")}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === use.inputPortId}
                      onClick={() => {
                        setBlocking(use);
                        setReason("");
                      }}
                      data-testid={`block-dp-${use.outputPortId}`}
                    >
                      <ShieldAlert className="mr-1.5 size-3.5" aria-hidden />
                      {t("dataProducts.uses.block")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={Boolean(blocking)} onOpenChange={(o) => !o && setBlocking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dataProducts.uses.blockDialogTitle")}</DialogTitle>
            <DialogDescription>
              {blocking
                ? t("dataProducts.uses.blockDialogDesc", {
                    name: blocking.sqlName,
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="dp-block-reason">
              {t("dataProducts.uses.blockReasonLabel")}
            </Label>
            <Textarea
              id="dp-block-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("dataProducts.uses.blockReasonPlaceholder")}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlocking(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={!blocking || busyId === blocking.inputPortId}
              onClick={handleConfirmBlock}
              data-testid="confirm-block-dp"
            >
              {t("dataProducts.uses.blockConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PanelCard>
  );
}
