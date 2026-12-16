"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Loader2,
  Package,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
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
  ToneBadge,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  addOutputPort,
  apiErrorMessage,
  createDataProduct,
  fetchWorkspaceGroups,
  previewOutputPort,
  productSqlName,
  sqlWord,
  updateOutputPort,
  useDataProductOptions,
  type DataProductDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
  type OutputPortPreviewDto,
} from "@/lib/data-products";
import { InheritedTag } from "./inherited-tag";
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";

export interface PublishDataProductSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** SQL definition from the query editor (for live_sql mode). */
  sql: string;
  /** Optional pre-fill (e.g. from Data Request title/domain/description/groups). */
  prefill?: {
    name?: string;
    domain?: string;
    description?: string;
    portName?: string;
    owningGroupId?: string;
    audienceGroupIds?: string[];
    lockOwner?: boolean;
  };
  /** When editing an existing Output Port from `/query?port=<assetId>`. */
  editing?: {
    product: DataProductDto;
    port: DataProductOutputPortDto;
  } | null;
  onPublished: (product: DataProductDto, port: DataProductOutputPortDto) => void;
}

type PublishMode = "new_product" | "add_port";

/**
 * 1-click Publish as Data Product sheet opened from `/query` and Data Requests.
 * Supports:
 * 1. Creating a new Data Product + its first `live_sql` Output Port atomically
 * 2. Adding a new `live_sql` Output Port to an existing Data Product you own/manage
 * 3. Editing an existing `live_sql` Output Port (with breaking-change detection)
 */
export function PublishDataProductSheet({
  open,
  onOpenChange,
  sql,
  prefill,
  editing,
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
  const [intendedAudience, setIntendedAudience] = useState("");
  const [owningGroupId, setOwningGroupId] = useState("");
  const [targetProductId, setTargetProductId] = useState("");
  const [audienceGroupIds, setAudienceGroupIds] = useState<string[]>([]);
  const [allGroups, setAllGroups] = useState<DataProductGroupDto[]>([]);

  const [preview, setPreview] = useState<OutputPortPreviewDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Guard so async prop/option refreshes never clobber user typing.
  const filledFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      filledFor.current = null;
      return;
    }
    const key = editing
      ? `edit:${editing.port.id}`
      : `new:${prefill?.name ?? ""}:${prefill?.domain ?? ""}`;
    if (filledFor.current === key) return;
    filledFor.current = key;

    setSubmitError(null);
    if (editing) {
      setName(editing.product.name);
      setSlug(editing.product.slug);
      setSlugTouched(true);
      setDomain(editing.product.domain);
      setPortName(editing.port.portName);
      setDescription(editing.port.description || editing.product.description);
      setIntendedAudience(editing.product.intendedAudience);
      setOwningGroupId(editing.port.owningGroup.id);
      setTargetProductId(editing.product.id);
      setAudienceGroupIds([]);
    } else {
      setMode("new_product");
      const initName = prefill?.name ?? "";
      setName(initName);
      setSlug(sqlWord(initName));
      setSlugTouched(false);
      setDomain(prefill?.domain ?? "");
      setPortName(prefill?.portName ?? "main");
      setDescription(prefill?.description ?? "");
      setIntendedAudience("");
      if (prefill?.owningGroupId) setOwningGroupId(prefill.owningGroupId);
      setAudienceGroupIds(prefill?.audienceGroupIds ?? []);
    }
  }, [
    open,
    editing,
    prefill?.name,
    prefill?.domain,
    prefill?.description,
    prefill?.portName,
    prefill?.owningGroupId,
    prefill?.audienceGroupIds,
  ]);

  // Seed default owning group + target product once options arrive.
  useEffect(() => {
    if (!open || !options) return;
    if (!owningGroupId && options.groups.length > 0) {
      setOwningGroupId(options.groups[0]!.id);
    }
    if (!targetProductId && options.editableProducts.length > 0) {
      setTargetProductId(options.editableProducts[0]!.id);
    }
  }, [open, options, owningGroupId, targetProductId]);

  // Fetch workspace groups for audience picker when sheet opens.
  useEffect(() => {
    if (!open || editing) return;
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
  }, [open, editing, options?.groups]);

  // Debounced live Output Port preview (Strict-Floor + Input Ports + breaking changes).
  const activeOwningGroupId =
    mode === "add_port" && !editing
      ? options?.editableProducts.find((p) => p.id === targetProductId)
          ?.owningGroupId || owningGroupId
      : owningGroupId;

  useEffect(() => {
    if (!open || !sql.trim()) {
      setPreview(null);
      return;
    }
    let alive = true;
    setPreviewLoading(true);
    setPreviewError(null);
    const timer = setTimeout(() => {
      previewOutputPort({
        portType: "live_sql",
        sqlDefinition: sql,
        owningGroupId: activeOwningGroupId || undefined,
        existingPortId: editing?.port.id,
      })
        .then((res) => {
          if (alive) setPreview(res);
        })
        .catch(async (err) => {
          if (alive) {
            setPreview(null);
            setPreviewError(await apiErrorMessage(err));
          }
        })
        .finally(() => {
          if (alive) setPreviewLoading(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, sql, activeOwningGroupId, editing?.port.id]);

  const selectedTarget = options?.editableProducts.find(
    (p) => p.id === targetProductId,
  );
  const resolvedSlug = editing
    ? editing.product.slug
    : mode === "add_port"
      ? selectedTarget?.slug ?? "product"
      : slug || sqlWord(name) || "product";
  const resolvedSqlName = productSqlName(resolvedSlug, portName || "main");

  const canSubmit =
    !saving &&
    !previewLoading &&
    Boolean(sql.trim()) &&
    (preview ? preview.canPublish : false) &&
    (editing
      ? true
      : mode === "new_product"
        ? Boolean(name.trim() && domain.trim() && owningGroupId)
        : Boolean(targetProductId && portName.trim()));

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setSubmitError(null);
    try {
      let updated: DataProductDto;
      let targetPort: DataProductOutputPortDto | undefined;
      if (editing) {
        updated = await updateOutputPort(editing.product.id, editing.port.id, {
          description: description.trim() || undefined,
          sqlDefinition: sql,
          owningGroupId: owningGroupId || undefined,
        });
        targetPort = updated.outputPorts.find((p) => p.id === editing.port.id);
        toast.success(
          t("dataProducts.publish.updatedToast", { name: resolvedSqlName }),
        );
      } else if (mode === "add_port") {
        const cleanPort = sqlWord(portName) || "main";
        updated = await addOutputPort(targetProductId, {
          portName: cleanPort,
          displayName: portName.trim(),
          description: description.trim() || undefined,
          portType: "live_sql",
          sqlDefinition: sql,
          owningGroupId: owningGroupId || undefined,
        });
        targetPort = updated.outputPorts.find((p) => p.portName === cleanPort);
        toast.success(
          t("dataProducts.publish.addedPortToast", { name: resolvedSqlName }),
        );
      } else {
        const cleanSlug = sqlWord(slug || name);
        const cleanPort = sqlWord(portName) || "main";
        updated = await createDataProduct({
          name: name.trim(),
          slug: cleanSlug || undefined,
          domain: domain.trim(),
          description: description.trim() || undefined,
          intendedAudience: intendedAudience.trim() || undefined,
          owningGroupId,
          audience: audienceGroupIds.map((groupId) => ({
            groupId,
            role: "data-reader",
          })),
          initialPort: {
            portName: cleanPort,
            displayName: portName.trim() || name.trim(),
            description: description.trim() || undefined,
            portType: "live_sql",
            sqlDefinition: sql,
          },
        });
        targetPort = updated.outputPorts[0];
        toast.success(
          t("dataProducts.publish.createdToast", {
            name: targetPort?.sqlName ?? resolvedSqlName,
          }),
        );
      }
      if (targetPort) {
        onPublished(updated, targetPort);
      }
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
            {editing
              ? t("dataProducts.publish.editTitle")
              : t("dataProducts.publish.title")}
          </SheetTitle>
          <SheetDescription>
            {editing
              ? t("dataProducts.publish.editSubtitle")
              : t("dataProducts.publish.subtitle")}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 px-4 pb-4">
          {!editing && (options?.editableProducts.length ?? 0) > 0 && (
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

          {!editing && mode === "add_port" && (
            <div className="space-y-1.5">
              <Label htmlFor="dp-target-product">
                {t("dataProducts.publish.selectProduct")}
              </Label>
              <Select
                value={targetProductId}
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

          {!editing && mode === "new_product" && (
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

          {!editing && mode === "add_port" && (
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

          <div className="space-y-1.5">
            <Label htmlFor="dp-owning-group">
              {t("dataProducts.fields.owningGroup")} *
            </Label>
            <Select
              value={owningGroupId}
              onValueChange={setOwningGroupId}
              disabled={
                Boolean(prefill?.lockOwner) ||
                loadingOptions ||
                (options?.groups.length ?? 0) === 0
              }
            >
              <SelectTrigger id="dp-owning-group" data-testid="dp-owning-group">
                <SelectValue
                  placeholder={t("dataProducts.publish.selectGroup")}
                />
              </SelectTrigger>
              <SelectContent>
                {(options?.groups ?? []).map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              {t("dataProducts.publish.owningGroupHint")}
            </p>
          </div>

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

          {!editing && mode === "new_product" && (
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

          {/* Live Preview: Strict-Floor columns & Input Ports */}
          <div className="space-y-2 rounded-[6px] border-2 border-border p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <ShieldCheck className="size-3.5" aria-hidden />
                {t("dataProducts.publish.previewHeading")}
              </span>
              {previewLoading && (
                <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
              )}
            </div>

            {previewError && (
              <Alert variant="destructive">
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            )}

            {preview?.breakingChanges?.breaking && (
              <Alert variant="destructive" data-testid="dp-breaking-warning">
                <AlertTriangle className="size-4" />
                <AlertDescription>
                  {t("dataProducts.publish.breakingWarning", {
                    bump: preview.breakingChanges.recommendedBump,
                    removed: preview.breakingChanges.removedColumns.join(", "),
                  })}
                </AlertDescription>
              </Alert>
            )}

            {preview && preview.problems.length > 0 && (
              <Alert variant="destructive" data-testid="dp-preview-problems">
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {preview.problems.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {preview && preview.inputs.length > 0 && (
              <div className="space-y-1">
                <p className="flex items-center gap-1 text-[11px] font-semibold">
                  <GitBranch className="size-3" aria-hidden />
                  {t("dataProducts.publish.derivedInputs")} (
                  {preview.inputs.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {preview.inputs.map((inp) => (
                    <ToneBadge
                      key={inp.assetId}
                      tone={
                        inp.blocked || inp.groupCanQuery === false
                          ? "error"
                          : "neutral"
                      }
                    >
                      {inp.sqlName}
                    </ToneBadge>
                  ))}
                </div>
              </div>
            )}

            {preview && preview.columns.length > 0 && (
              <div className="space-y-1 pt-1">
                <p className="text-[11px] font-semibold">
                  {t("dataProducts.publish.columnsPreview")} (
                  {preview.columns.length})
                </p>
                <div className="max-h-40 divide-y divide-border overflow-y-auto rounded border border-border text-xs">
                  {preview.columns.map((col) => (
                    <div
                      key={col.name}
                      className="flex items-center justify-between gap-2 px-2 py-1"
                    >
                      <span className="truncate font-mono">{col.name}</span>
                      {col.floor ? (
                        <InheritedTag
                          floor={col.floor}
                          from={col.from}
                          traced={col.traced}
                        />
                      ) : (
                        <span className="text-[10px] text-muted-foreground">
                          clear
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {preview?.canPublish && (
              <p className="flex items-center gap-1.5 text-xs text-accent-ink">
                <CheckCircle2 className="size-3.5" aria-hidden />
                {t("dataProducts.publish.readyToPublish")}
              </p>
            )}
          </div>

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
            {editing
              ? t("dataProducts.publish.savePort")
              : mode === "add_port"
                ? t("dataProducts.publish.addPort")
                : t("dataProducts.publish.publishButton")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
