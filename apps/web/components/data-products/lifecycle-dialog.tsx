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
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@workspace/ui/components";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  transitionDataProductLifecycle,
  useDataProducts,
  type DataProductDto,
  type TransitionDataProductLifecycleDto,
} from "@/lib/data-products";
import { ConsumersPanel } from "./consumers-panel";

const DAY = 86_400_000;
/** yyyy-mm-dd of a date, for a date input. */
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

interface Sunset {
  date: string;
  replacement: string;
  note: string;
}

/**
 * What a deprecation says: until when the product can be read, what to read
 * instead, and why. Readers and downstream teams are told all three.
 */
function DeprecationFields({
  productId,
  value,
  onChange,
}: {
  productId: string;
  value: Sunset;
  onChange: (next: Sunset) => void;
}) {
  const { t } = useTranslation();
  const { data: products } = useDataProducts();
  const candidates = products.filter(
    (p) =>
      p.id !== productId &&
      p.lifecycleStatus !== "deprecated" &&
      p.lifecycleStatus !== "retired",
  );
  const now = Date.now();
  return (
    <div className="space-y-3 rounded-[4px] border border-border p-3" data-testid="dp-sunset">
      <div className="space-y-1.5">
        <Label htmlFor="dp-sunset-date" className="text-xs">
          {t("dataProducts.lifecycleDialog.sunsetDate")}
        </Label>
        <Input
          id="dp-sunset-date"
          type="date"
          value={value.date}
          min={dayOf(new Date(now + DAY))}
          max={dayOf(new Date(now + 729 * DAY))}
          onChange={(e) => onChange({ ...value, date: e.target.value })}
          data-testid="dp-sunset-date"
        />
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.lifecycleDialog.sunsetHint")}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dp-sunset-replacement" className="text-xs">
          {t("dataProducts.lifecycleDialog.replacement")}
        </Label>
        <Select
          value={value.replacement || "none"}
          onValueChange={(next) =>
            onChange({ ...value, replacement: next === "none" ? "" : next })
          }
        >
          <SelectTrigger id="dp-sunset-replacement" data-testid="dp-sunset-replacement">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              {t("dataProducts.lifecycleDialog.noReplacement")}
            </SelectItem>
            {candidates.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dp-sunset-note" className="text-xs">
          {t("dataProducts.lifecycleDialog.deprecationNote")}
        </Label>
        <Textarea
          id="dp-sunset-note"
          rows={2}
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          data-testid="dp-sunset-note"
        />
      </div>
    </div>
  );
}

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
  const sunsetOf = (): Sunset => ({
    date: product.sunset
      ? dayOf(new Date(product.sunset.at))
      : dayOf(new Date(Date.now() + 90 * DAY)),
    replacement: product.sunset?.replacement?.id ?? "",
    note: product.sunset?.note ?? "",
  });
  const [sunset, setSunset] = useState<Sunset>(sunsetOf);

  useEffect(() => {
    if (!open) return;
    setStage(product.lifecycleStatus);
    setBadge(product.badge);
    setSunset(sunsetOf());
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product.lifecycleStatus, product.badge, product.sunset]);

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

  const deprecating = stage === "deprecated";
  const initialSunset = sunsetOf();
  const sunsetChanged =
    deprecating &&
    (product.lifecycleStatus !== "deprecated" ||
      sunset.date !== initialSunset.date ||
      sunset.replacement !== initialSunset.replacement ||
      sunset.note !== initialSunset.note);
  // A Certified badge that asks to be certified again: picking it again does.
  const recertify =
    badge === "certified" &&
    product.badge === "certified" &&
    product.certification?.state === "recertify";
  const changed =
    stage !== product.lifecycleStatus ||
    badge !== product.badge ||
    sunsetChanged ||
    recertify;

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
          ...((badge !== product.badge || recertify) && !retiring
            ? { badge: badge as TrustBadge }
            : {}),
          ...(deprecating
            ? {
                // The end of that day, wherever the reader is.
                sunsetAt: new Date(`${sunset.date}T23:59:59Z`),
                replacementProductId: sunset.replacement || null,
                deprecationNote: sunset.note.trim() || null,
              }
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

          {deprecating && (
            <DeprecationFields
              productId={product.id}
              value={sunset}
              onChange={setSunset}
            />
          )}

          {(retiring ||
            (deprecating && product.lifecycleStatus !== "deprecated")) && (
            <ConsumersPanel
              productId={product.id}
              enabled={open && product.canManage}
              compact
            />
          )}

          {recertify && (
            <Alert data-testid="dp-recertify-note">
              <AlertDescription>
                {t("dataProducts.lifecycleDialog.recertify", {
                  reason: product.certification?.reason ?? "",
                })}
              </AlertDescription>
            </Alert>
          )}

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
            disabled={saving || !changed || (deprecating && !sunset.date)}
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
