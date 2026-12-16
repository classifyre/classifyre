"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Code2,
  Loader2,
  ShieldCheck,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Input,
  Label,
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
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import {
  addOutputPort,
  apiErrorMessage,
  previewOutputPort,
  productSqlName,
  sqlWord,
  type DataProductDto,
  type OutputPortPreviewDto,
} from "@/lib/data-products";
import { tileActiveClass, tileIdleClass } from "@/components/panel-card";
import { InheritedTag } from "./inherited-tag";

/**
 * Sheet opened from `/data-products/[id]` to add either:
 * - a `live_sql` Output Port (custom SQL view)
 * - a `governed_table` Output Port (direct projection of a governed catalog table)
 */
export function AddOutputPortSheet({
  product,
  open,
  onOpenChange,
  onAdded,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (updated: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [portType, setPortType] = useState<"live_sql" | "governed_table">(
    "governed_table",
  );
  const [portName, setPortName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [sqlDefinition, setSqlDefinition] = useState("");

  const [catalog, setCatalog] = useState<QueryCatalog | null>(null);
  const [sourceAssetId, setSourceAssetId] = useState("");
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);

  const [preview, setPreview] = useState<OutputPortPreviewDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let alive = true;
    fetchCatalog()
      .then((c) => {
        if (alive) setCatalog(c);
      })
      .catch(() => {
        if (alive) setCatalog(null);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const tables = useMemo(
    () =>
      (catalog?.sources ?? []).flatMap((s) =>
        s.tables
          .filter((tbl) => tbl.canQuery)
          .map((tbl) => ({ ...tbl, sourceName: s.name })),
      ),
    [catalog],
  );

  const chosenTable = useMemo(
    () => tables.find((tbl) => tbl.assetId === sourceAssetId) ?? null,
    [tables, sourceAssetId],
  );

  useEffect(() => {
    if (!chosenTable) return;
    setSelectedColumns(chosenTable.columns.map((c) => c.name));
    if (!portName) setPortName(sqlWord(chosenTable.name));
    if (!displayName) setDisplayName(chosenTable.name);
  }, [chosenTable, portName, displayName]);

  useEffect(() => {
    if (!open) {
      setPreview(null);
      return;
    }
    const ready =
      portType === "live_sql"
        ? Boolean(sqlDefinition.trim())
        : Boolean(sourceAssetId);
    if (!ready) {
      setPreview(null);
      return;
    }
    let alive = true;
    setPreviewLoading(true);
    setPreviewError(null);
    const timer = setTimeout(() => {
      previewOutputPort({
        portType,
        sqlDefinition: portType === "live_sql" ? sqlDefinition : undefined,
        sourceAssetId:
          portType === "governed_table" ? sourceAssetId : undefined,
        selectedColumns:
          portType === "governed_table" ? selectedColumns : undefined,
        owningGroupId: product.owningGroup.id,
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
  }, [
    open,
    portType,
    sqlDefinition,
    sourceAssetId,
    selectedColumns,
    product.owningGroup.id,
  ]);

  const cleanPort = sqlWord(portName);
  const canSubmit =
    !saving &&
    !previewLoading &&
    Boolean(cleanPort) &&
    Boolean(preview?.canPublish);

  const toggleCol = (col: string) => {
    setSelectedColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col],
    );
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await addOutputPort(product.id, {
        portName: cleanPort,
        displayName: displayName.trim() || cleanPort,
        description: description.trim() || undefined,
        portType,
        sqlDefinition: portType === "live_sql" ? sqlDefinition : undefined,
        sourceAssetId:
          portType === "governed_table" ? sourceAssetId : undefined,
        selectedColumns:
          portType === "governed_table" ? selectedColumns : undefined,
      });
      toast.success(
        t("dataProducts.publish.addedPortToast", {
          name: productSqlName(product.slug, cleanPort),
        }),
      );
      onAdded(updated);
      setPortName("");
      setDisplayName("");
      setDescription("");
      setSqlDefinition("");
      setSourceAssetId("");
      onOpenChange(false);
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="flex w-full flex-col overflow-y-auto sm:max-w-xl"
        data-testid="add-output-port-sheet"
      >
        <SheetHeader>
          <SheetTitle className="font-serif uppercase tracking-[0.06em]">
            {t("dataProducts.ports.addTitle")}
          </SheetTitle>
          <SheetDescription>
            {t("dataProducts.ports.addSubtitle", { name: product.name })}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 px-4 pb-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPortType("governed_table")}
              className={`rounded-[6px] border-2 px-3 py-2 text-left text-xs font-semibold ${
                portType === "governed_table" ? tileActiveClass : tileIdleClass
              }`}
              data-testid="port-type-governed-table"
            >
              <Table2 className="mb-1 size-4" aria-hidden />
              {t("dataProducts.portType.governed_table")}
            </button>
            <button
              type="button"
              onClick={() => setPortType("live_sql")}
              className={`rounded-[6px] border-2 px-3 py-2 text-left text-xs font-semibold ${
                portType === "live_sql" ? tileActiveClass : tileIdleClass
              }`}
              data-testid="port-type-live-sql"
            >
              <Code2 className="mb-1 size-4" aria-hidden />
              {t("dataProducts.portType.live_sql")}
            </button>
          </div>

          <div className="rounded-[6px] border-2 border-border bg-muted/40 px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("dataProducts.publish.sqlAddressLabel")}
            </p>
            <code className="mt-0.5 block font-mono text-sm font-semibold">
              {productSqlName(product.slug, cleanPort || "port")}
            </code>
          </div>

          {portType === "governed_table" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>{t("dataProducts.ports.sourceTable")} *</Label>
                <Select value={sourceAssetId} onValueChange={setSourceAssetId}>
                  <SelectTrigger data-testid="port-source-table">
                    <SelectValue
                      placeholder={t("dataProducts.ports.selectTable")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {tables.map((tbl) => (
                      <SelectItem key={tbl.assetId} value={tbl.assetId}>
                        {tbl.sqlName} ({tbl.sourceName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {chosenTable && (
                <div className="space-y-1.5">
                  <Label>
                    {t("dataProducts.ports.projectedColumns")} (
                    {selectedColumns.length}/{chosenTable.columns.length})
                  </Label>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-[6px] border border-border p-2 text-xs">
                    {chosenTable.columns.map((col) => (
                      <label
                        key={col.name}
                        className="flex cursor-pointer items-center gap-2 py-0.5"
                      >
                        <Checkbox
                          checked={selectedColumns.includes(col.name)}
                          onCheckedChange={() => toggleCol(col.name)}
                        />
                        <span className="font-mono">{col.name}</span>
                        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                          {col.type}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="add-port-sql">
                {t("dataProducts.ports.sqlDefinition")} *
              </Label>
              <Textarea
                id="add-port-sql"
                data-testid="port-sql-input"
                rows={5}
                className="font-mono text-xs"
                value={sqlDefinition}
                onChange={(e) => setSqlDefinition(e.target.value)}
                placeholder="SELECT id, region, SUM(amount) AS revenue FROM ..."
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="add-port-name">
                {t("dataProducts.fields.portName")} *
              </Label>
              <Input
                id="add-port-name"
                data-testid="add-port-name"
                className="font-mono"
                value={portName}
                onChange={(e) => setPortName(sqlWord(e.target.value))}
                placeholder="daily_revenue"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-port-display">
                {t("dataProducts.fields.displayName")}
              </Label>
              <Input
                id="add-port-display"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Daily Revenue"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="add-port-desc">
              {t("dataProducts.fields.description")}
            </Label>
            <Textarea
              id="add-port-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2 rounded-[6px] border-2 border-border p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <ShieldCheck className="size-3.5" aria-hidden />
                {t("dataProducts.publish.previewHeading")}
              </span>
              {previewLoading && <Loader2 className="size-3.5 animate-spin" />}
            </div>
            {previewError && (
              <Alert variant="destructive">
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            )}
            {preview && preview.problems.length > 0 && (
              <Alert variant="destructive">
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {preview.problems.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {preview && preview.columns.length > 0 && (
              <div className="max-h-36 divide-y divide-border overflow-y-auto rounded border border-border text-xs">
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
            )}
            {preview?.canPublish && (
              <p className="flex items-center gap-1.5 text-xs text-accent-ink">
                <CheckCircle2 className="size-3.5" aria-hidden />
                {t("dataProducts.publish.readyToPublish")}
              </p>
            )}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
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
            data-testid="confirm-add-port"
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.publish.addPort")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
