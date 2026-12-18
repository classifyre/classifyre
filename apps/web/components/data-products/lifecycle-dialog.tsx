"use client";

import { useEffect, useId, useState } from "react";
import { Loader2, Lock } from "lucide-react";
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
} from "@workspace/ui/components";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  transitionDataProductLifecycle,
  type DataProductDto,
  type TransitionDataProductLifecycleDto,
} from "@/lib/data-products";

type Stage = NonNullable<TransitionDataProductLifecycleDto["lifecycleStatus"]>;
type TrustBadge = NonNullable<TransitionDataProductLifecycleDto["badge"]>;

const STAGES = ["draft", "active", "deprecated", "retired"] as const;
const BADGES = ["none", "promoted", "certified"] as const;

/** One choice of a few, as a segmented control with what it means below. */
function Segments<T extends string>({
  label,
  testId,
  value,
  onChange,
  options,
}: {
  label: string;
  testId: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; hint: string; blocked?: string }[];
}) {
  const id = useId();
  const blocked = options.filter((one) => one.blocked);
  return (
    <div className="space-y-1.5">
      <Label id={id} className="text-xs">
        {label}
      </Label>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        className="w-full"
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => next && onChange(next as T)}
        data-testid={testId}
      >
        {options.map((one) => (
          <ToggleGroupItem
            key={one.value}
            value={one.value}
            disabled={Boolean(one.blocked)}
            className="flex-1 px-2 text-xs"
            data-testid={`${testId}-${one.value}`}
          >
            {one.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p
        className="text-xs text-muted-foreground"
        data-testid={`${testId}-hint`}
      >
        {options.find((one) => one.value === value)?.hint}
      </p>
      {blocked.length > 0 && (
        <ul
          className="space-y-0.5 text-[11px] text-muted-foreground"
          data-testid={`${testId}-blocked`}
        >
          {blocked.map((one) => (
            <li key={one.value} className="flex gap-1">
              <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
              {one.label}: {one.blocked}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Where a product is on its way from draft to retired, and who vouches. */
export function LifecycleDialog({
  product,
  open,
  onOpenChange,
  onUpdated,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (updated: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<string>(product.lifecycleStatus);
  const [badge, setBadge] = useState<string>(product.badge);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStage(product.lifecycleStatus);
    setBadge(product.badge);
    setError(null);
  }, [open, product.lifecycleStatus, product.badge]);

  const proposed = product.lifecycleStatus === "proposed";
  const live = product.outputPorts.some((port) => port.isPublished);
  const retiring = stage === "retired" && product.lifecycleStatus !== "retired";
  const gate = product.certificationGate;
  const openChecks = gate.checks.filter((check) => !check.passed).length;

  /** Why something cannot be picked; nothing when it can. */
  const stageBlocked = (one: Stage) => {
    if (one === product.lifecycleStatus) return undefined;
    if (proposed && one !== "retired") {
      return t("dataProducts.lifecycleDialog.claimFirst");
    }
    if (!product.canManage) return t("dataProducts.lifecycleDialog.needsOwner");
    return one === "active" && !live
      ? t("dataProducts.lifecycleDialog.publishFirst")
      : undefined;
  };
  const badgeBlocked = (one: TrustBadge) => {
    if (one === product.badge) return undefined;
    if (one === "certified") {
      if (!gate.passed) {
        return t("dataProducts.lifecycleDialog.checksOpen", {
          count: openChecks,
        });
      }
      return product.canCertify
        ? undefined
        : t("dataProducts.lifecycleDialog.needsCertifier");
    }
    if (!product.canManage) return t("dataProducts.lifecycleDialog.needsOwner");
    return one === "promoted" && !live
      ? t("dataProducts.lifecycleDialog.publishFirst")
      : undefined;
  };

  const changed = stage !== product.lifecycleStatus || badge !== product.badge;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onUpdated(
        await transitionDataProductLifecycle(product.id, {
          ...(stage !== product.lifecycleStatus
            ? { lifecycleStatus: stage as Stage }
            : {}),
          // Retiring takes the badge off by itself.
          ...(badge !== product.badge && !retiring
            ? { badge: badge as TrustBadge }
            : {}),
        }),
      );
      toast.success(
        retiring
          ? t("dataProducts.detail.retiredToast", { name: product.name })
          : t("dataProducts.lifecycleDialog.updatedToast"),
      );
      onOpenChange(false);
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="dp-lifecycle-dialog">
        <DialogHeader>
          <DialogTitle>{t("dataProducts.lifecycleDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.lifecycleDialog.subtitle")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Segments
            label={t("dataProducts.lifecycleDialog.lifecycleLabel")}
            testId="dp-stage"
            value={stage}
            onChange={setStage}
            options={STAGES.map((one) => ({
              value: one as string,
              label: t(`dataProducts.lifecycle.${one}`),
              hint: t(`dataProducts.lifecycleDialog.stage.${one}`),
              blocked: stageBlocked(one),
            }))}
          />

          {retiring ? (
            <Alert variant="destructive" data-testid="dp-retire-note">
              <AlertDescription>
                {t("dataProducts.detail.retireDesc")}
              </AlertDescription>
            </Alert>
          ) : (
            !proposed && (
              <Segments
                label={t("dataProducts.lifecycleDialog.badgeLabel")}
                testId="dp-trust"
                value={badge}
                onChange={setBadge}
                options={BADGES.map((one) => ({
                  value: one as string,
                  label: t(`dataProducts.badge.${one}`),
                  hint: t(`dataProducts.lifecycleDialog.trust.${one}`),
                  blocked: badgeBlocked(one),
                }))}
              />
            )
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
            variant={retiring ? "destructive" : "default"}
            disabled={saving || !changed}
            onClick={() => void save()}
            data-testid="dp-lifecycle-save"
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {retiring ? t("dataProducts.actions.retire") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
