"use client";

import { useEffect, useState } from "react";
import {
  Loader2,
  Package,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  MultiSelect,
  MultiSelectContent,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Textarea,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  addOutputPort,
  apiErrorMessage,
  createDataProduct,
  fetchWorkspaceGroups,
  productSqlName,
  sqlWord,
  useDataProductOptions,
  type DataProductDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import { OutputPortInputsList } from "./output-port-cards";
import { OutputPreview, useOutputPreview } from "./output-preview";
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";

export interface PublishDataProductSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** SQL to publish, from the SQL editor. Without it the port starts empty. */
  sql?: string;
  /** A canvas to start drafting from, from the workbench's Visual Schema. */
  spec?: VisualQuerySpec | null;
  /** Add the port to this product instead of letting the person choose. */
  target?: Pick<DataProductDto, "id" | "slug" | "name"> | null;
  /** The port is a draft when it has no SQL, no team, or waits for an owner. */
  onPublished: (product: DataProductDto, port?: DataProductOutputPortDto) => void;
}

/** Where to go after the sheet: a draft is worked on, a live port is shown. */
export function productPath(
  product: Pick<DataProductDto, "id">,
  port?: Pick<DataProductOutputPortDto, "id" | "isPublished">,
): string {
  return port && !port.isPublished
    ? `/data-products/${product.id}/build?port=${port.id}`
    : `/data-products/${product.id}`;
}

type PublishMode = "new_product" | "add_port";

/** Radix selects cannot hold an empty value. */
const NO_TEAM = "none";

/**
 * Start or publish a Data Product, or add an output port to one. Opened from
 * the storefront, from a product, and from the SQL workbench with its SQL or
 * canvas. Someone without a publishing team proposes it instead.
 */
export function PublishDataProductSheet({
  open,
  onOpenChange,
  sql = "",
  spec = null,
  target = null,
  onPublished,
}: PublishDataProductSheetProps) {
  const { t } = useTranslation();
  const { data: options, loading: loadingOptions } =
    useDataProductOptions(open);

  const [mode, setMode] = useState<PublishMode>("new_product");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [domain, setDomain] = useState("");
  const [portName, setPortName] = useState("main");
  const [description, setDescription] = useState("");
  const [owningGroupId, setOwningGroupId] = useState("");
  const [targetProductId, setTargetProductId] = useState("");
  const [audienceGroupIds, setAudienceGroupIds] = useState<string[]>([]);
  const [allGroups, setAllGroups] = useState<DataProductGroupDto[]>([]);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const drafting = !sql.trim();
  const canPublish = Boolean(options?.canPublish && options.groups.length);

  useEffect(() => {
    if (!open) return;
    setMode(target ? "add_port" : "new_product");
    setName("");
    setSlug("");
    setSlugTouched(false);
    setDomain("");
    setPortName(target ? "" : "main");
    setDescription("");
    setOwningGroupId("");
    setTargetProductId(target?.id ?? "");
    setAudienceGroupIds([]);
    setSubmitError(null);
    // Only opening the sheet empties it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // What the person has not chosen yet: their first team and first product.
  const teamId = owningGroupId || (canPublish ? options!.groups[0]!.id : NO_TEAM);
  const proposing = mode === "new_product" && teamId === NO_TEAM;
  const productId = targetProductId || options?.editableProducts[0]?.id || "";

  // Fetch workspace groups for audience picker when sheet opens.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchWorkspaceGroups()
      .then((groups) => {
        if (alive) setAllGroups(groups);
      })
      .catch(() => {
        if (alive && options?.groups) setAllGroups(options.groups);
      });
    return () => {
      alive = false;
    };
  }, [open, options?.groups]);

  const selectedTarget =
    target ?? options?.editableProducts.find((p) => p.id === productId);
  const existing = options?.editableProducts.find((p) => p.id === productId);
  const output = useOutputPreview({
    enabled: open,
    sql,
    productId: mode === "add_port" ? productId || undefined : undefined,
    owningGroupId:
      mode === "add_port"
        ? (existing?.owningGroupId ?? undefined)
        : proposing
          ? undefined
          : teamId,
  });

  const resolvedSlug =
    mode === "add_port"
      ? (selectedTarget?.slug ?? "product")
      : slug || sqlWord(name) || "product";
  const resolvedSqlName = productSqlName(resolvedSlug, portName || "main");

  // SQL that an owner still has to agree to is kept as a draft, and a proposal
  // always is one: only SQL that cannot work at all stops the button.
  const sqlReady =
    drafting ||
    proposing ||
    (!output.loading &&
      Boolean(output.preview?.canPublish || output.preview?.needsConsent));
  const canSubmit =
    !saving &&
    sqlReady &&
    Boolean(portName.trim()) &&
    (mode === "new_product"
      ? Boolean(name.trim() && domain.trim() && options)
      : Boolean(productId));

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setSubmitError(null);
    const port = {
      portName: sqlWord(portName) || "main",
      displayName: portName.trim(),
      description: description.trim() || undefined,
      ...(drafting ? { spec: spec ?? undefined } : { sqlDefinition: sql }),
    };
    try {
      const updated =
        mode === "add_port"
          ? await addOutputPort(productId, port)
          : await createDataProduct({
              name: name.trim(),
              slug: sqlWord(slug || name) || undefined,
              domain: domain.trim(),
              description: description.trim() || undefined,
              owningGroupId: proposing ? undefined : teamId,
              audience: proposing
                ? undefined
                : audienceGroupIds.map((groupId) => ({
                    groupId,
                    role: "data-reader",
                  })),
              initialPort: port,
            });
      const added = updated.outputPorts.find(
        (p) => p.portName === port.portName,
      );
      toast.success(
        t(
          proposing
            ? "dataProducts.publish.proposedToast"
            : added?.isPublished
              ? "dataProducts.publish.createdToast"
              : drafting
                ? "dataProducts.publish.startedToast"
                : "dataProducts.publish.waitingToast",
          { name: added?.sqlName ?? resolvedSqlName },
        ),
      );
      onPublished(updated, added);
      onOpenChange(false);
    } catch (err) {
      setSubmitError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const groupsForAudience = allGroups.length > 0 ? allGroups : (options?.groups ?? []);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="flex w-full flex-col overflow-y-auto sm:max-w-xl"
        data-testid="publish-data-product-sheet"
      >
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 font-serif uppercase tracking-[0.06em]">
            <Package className="size-4" aria-hidden />
            {t(
              mode === "add_port"
                ? "dataProducts.ports.addTitle"
                : "dataProducts.actions.newProduct",
            )}
          </SheetTitle>
          <SheetDescription>
            {t(
              drafting
                ? "dataProducts.publish.startSubtitle"
                : "dataProducts.publish.subtitle",
            )}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 px-4 pb-4">
          {!target && (options?.editableProducts.length ?? 0) > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("new_product")}
                className={`rounded-[6px] border-2 px-3 py-2 text-left text-xs font-semibold ${
                  mode === "new_product" ? tileActiveClass : tileIdleClass
                }`}
                data-testid="dp-mode-new"
              >
                <Package className="mb-1 size-4" aria-hidden />
                {t("dataProducts.publish.modeNew")}
              </button>
              <button
                type="button"
                onClick={() => setMode("add_port")}
                className={`rounded-[6px] border-2 px-3 py-2 text-left text-xs font-semibold ${
                  mode === "add_port" ? tileActiveClass : tileIdleClass
                }`}
                data-testid="dp-mode-add-port"
              >
                <Plus className="mb-1 size-4" aria-hidden />
                {t("dataProducts.publish.modeAddPort")}
              </button>
            </div>
          )}

          {/* Live canonical 3-part SQL address preview */}
          <div className="rounded-[6px] border-2 border-border bg-muted/40 px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("dataProducts.publish.sqlAddressLabel")}
            </p>
            <code
              className="mt-0.5 block font-mono text-sm font-semibold"
              data-testid="dp-sql-preview"
            >
              {resolvedSqlName}
            </code>
          </div>

          {!target && mode === "add_port" && (
            <div className="space-y-1.5">
              <Label htmlFor="dp-target-product">
                {t("dataProducts.publish.selectProduct")}
              </Label>
              <Select
                value={productId}
                onValueChange={setTargetProductId}
              >
                <SelectTrigger id="dp-target-product" data-testid="dp-target-product">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(options?.editableProducts ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({p.domain})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {mode === "new_product" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="dp-name">
                    {t("dataProducts.fields.name")} *
                  </Label>
                  <Input
                    id="dp-name"
                    data-testid="dp-name"
                    value={name}
                    placeholder={t("dataProducts.publish.namePlaceholder")}
                    onChange={(e) => {
                      const val = e.target.value;
                      setName(val);
                      if (!slugTouched) setSlug(sqlWord(val));
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dp-slug">
                    {t("dataProducts.fields.slug")}
                  </Label>
                  <Input
                    id="dp-slug"
                    data-testid="dp-slug"
                    className="font-mono"
                    value={slug}
                    placeholder="revenue_analytics"
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(sqlWord(e.target.value));
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="dp-domain">
                    {t("dataProducts.fields.domain")} *
                  </Label>
                  <Input
                    id="dp-domain"
                    data-testid="dp-domain"
                    list="dp-domains-list"
                    value={domain}
                    placeholder={t("dataProducts.publish.domainPlaceholder")}
                    onChange={(e) => setDomain(e.target.value)}
                  />
                  <datalist id="dp-domains-list">
                    {(options?.domains ?? []).map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dp-port-name">
                    {t("dataProducts.fields.portName")} *
                  </Label>
                  <Input
                    id="dp-port-name"
                    data-testid="dp-port-name"
                    className="font-mono"
                    value={portName}
                    placeholder="main"
                    onChange={(e) => setPortName(sqlWord(e.target.value))}
                  />
                </div>
              </div>
            </>
          )}

          {mode === "add_port" && (
            <div className="space-y-1.5">
              <Label htmlFor="dp-port-name">
                {t("dataProducts.fields.portName")} *
              </Label>
              <Input
                id="dp-port-name"
                data-testid="dp-port-name"
                className="font-mono"
                value={portName}
                placeholder="monthly_summary"
                onChange={(e) => setPortName(sqlWord(e.target.value))}
              />
            </div>
          )}

          {mode === "new_product" && (
            <div className="space-y-1.5">
              <Label htmlFor="dp-owning-group">
                {t("dataProducts.fields.owningGroup")}
              </Label>
              <Select
                value={teamId}
                onValueChange={setOwningGroupId}
                disabled={loadingOptions}
              >
                <SelectTrigger
                  id="dp-owning-group"
                  data-testid="dp-owning-group"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {canPublish &&
                    options?.groups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  <SelectItem value={NO_TEAM}>
                    {t("dataProducts.proposal.noTeam")}
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {t(
                  proposing
                    ? "dataProducts.proposal.hint"
                    : "dataProducts.publish.owningGroupHint",
                )}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="dp-description">
              {t("dataProducts.fields.description")}
            </Label>
            <Textarea
              id="dp-description"
              data-testid="dp-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("dataProducts.publish.descriptionPlaceholder")}
            />
          </div>

          {mode === "new_product" && !proposing && (
            <div className="space-y-1.5">
              <Label>{t("dataProducts.publish.audienceLabel")}</Label>
              <MultiSelect
                values={audienceGroupIds}
                onValuesChange={setAudienceGroupIds}
              >
                <MultiSelectTrigger className="w-full">
                  <MultiSelectValue
                    placeholder={t("dataProducts.publish.audiencePlaceholder")}
                  />
                </MultiSelectTrigger>
                <MultiSelectContent>
                  {groupsForAudience.map((g) => (
                    <MultiSelectItem key={g.id} value={g.id}>
                      {g.name}
                    </MultiSelectItem>
                  ))}
                </MultiSelectContent>
              </MultiSelect>
              <p className="text-[11px] text-muted-foreground">
                {t("dataProducts.publish.audienceHint")}
              </p>
            </div>
          )}

          {!drafting && (
            <div className="rounded-[6px] border-2 border-border p-3">
              <OutputPreview {...output}>
                {output.preview && output.preview.inputs.length > 0 && (
                  <OutputPortInputsList inputs={output.preview.inputs} />
                )}
              </OutputPreview>
            </div>
          )}

          {submitError && (
            <Alert variant="destructive">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}
        </div>

        <SheetFooter className="border-t border-border px-4 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            data-testid="dp-submit"
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t(
              proposing
                ? "dataProducts.proposal.propose"
                : drafting
                  ? "dataProducts.publish.startDrafting"
                  : output.preview?.needsConsent
                    ? "dataProducts.publish.askApproval"
                    : mode === "add_port"
                      ? "dataProducts.publish.addPort"
                      : "dataProducts.publish.publishButton",
            )}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
