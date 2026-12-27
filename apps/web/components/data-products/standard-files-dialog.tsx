"use client";

import { useEffect, useState } from "react";
import { FileArchive } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { FileActions, FilePreview } from "@/components/files/file-preview";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  downloadDataProductBundle,
  exportDataProductOdps,
  exportDataProductOssie,
  type DataProductDto,
  type OssieExportDto,
  type OssieFormat,
  type OssieLeftOutDto,
} from "@/lib/data-products";

type FileKind = "product" | OssieExportDto["files"][number]["kind"];

const LEFT_OUT = [
  "tables",
  "columns",
  "links",
  "metrics",
  "objects",
  "properties",
] as const satisfies readonly (keyof OssieLeftOutDto)[];

/**
 * A Data Product as the files other tools read: ODPS with its contracts, and
 * Apache Ossie for its metrics and business objects.
 */
export function StandardFilesDialog({
  product,
  open,
  onOpenChange,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<FileKind>("product");
  const [format, setFormat] = useState<OssieFormat>("0.3");
  const [odps, setOdps] = useState<string | null>(null);
  const [ossie, setOssie] = useState<OssieExportDto | null>(null);
  const [old, setOld] = useState<OssieExportDto | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setKind("product");
    setFormat("0.3");
    setOdps(null);
    setOssie(null);
    setOld(null);
    const failed = async (error: unknown) => {
      if (!gone) toast.error(await apiErrorMessage(error));
    };
    exportDataProductOdps(product.id)
      .then(({ yaml }) => !gone && setOdps(yaml))
      .catch(failed);
    exportDataProductOssie(product.id, "0.3")
      .then((files) => !gone && setOssie(files))
      .catch(failed);
    return () => {
      gone = true;
    };
  }, [open, product.id]);

  const chooseFormat = (next: OssieFormat) => {
    setFormat(next);
    if (next !== "0.1" || old) return;
    exportDataProductOssie(product.id, "0.1")
      .then(setOld)
      .catch(async (error) => {
        setFormat("0.3");
        toast.error(await apiErrorMessage(error));
      });
  };

  const shown = kind === "semantic_model" && format === "0.1" ? old : ossie;
  const file = shown?.files.find((one) => one.kind === kind);
  const text = kind === "product" ? odps : (file?.yaml ?? null);
  const fileName =
    kind === "product"
      ? `${product.slug}.odps.yaml`
      : (file?.path.split("/").at(-1) ?? "…");
  const leftOut = ossie
    ? LEFT_OUT.filter((what) => ossie.leftOut[what] > 0)
        .map(
          (what) =>
            `${t(`dataProducts.odps.leftOut.${what}`)}: ${ossie.leftOut[what]}`,
        )
        .join(", ")
    : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)] sm:max-w-3xl"
        data-testid="dp-odps-export-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {t("dataProducts.odps.exportTitle", { name: product.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              kind === "product"
                ? "dataProducts.odps.exportDesc"
                : `dataProducts.odps.files.${kind}Desc`,
            )}
          </DialogDescription>
        </DialogHeader>
        {!!ossie?.files.length && (
          <Tabs
            value={kind}
            onValueChange={(next) => setKind(next as FileKind)}
            // More files than fit on a phone scroll sideways.
            className="min-w-0 overflow-x-auto"
          >
            <TabsList aria-label={t("dataProducts.odps.files.label")}>
              <TabsTrigger value="product">
                {t("dataProducts.odps.files.product")}
              </TabsTrigger>
              {ossie.files.map((one) => (
                <TabsTrigger key={one.kind} value={one.kind}>
                  {t(`dataProducts.odps.files.${one.kind}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        {kind === "semantic_model" && (
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="ossie-format">
              {t("dataProducts.odps.files.format")}
            </Label>
            <Select
              value={format}
              onValueChange={(next) => chooseFormat(next as OssieFormat)}
            >
              <SelectTrigger id="ossie-format" className="w-auto min-w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0.3">
                  {t("dataProducts.odps.files.format03")}
                </SelectItem>
                <SelectItem value="0.1">
                  {t("dataProducts.odps.files.format01")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <FilePreview text={text} label={fileName} />
        {leftOut && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="dp-files-left-out"
          >
            {t("dataProducts.odps.files.leftOut", { what: leftOut })}
          </p>
        )}
        {(ossie?.leftOut.dialects ?? 0) > 0 && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="dp-files-other-dialect"
          >
            {t("dataProducts.odps.files.otherDialect", {
              count: ossie!.leftOut.dialects,
            })}
          </p>
        )}
        <DialogFooter className="sm:flex-wrap">
          <FileActions text={text} fileName={fileName} />
          <Button
            onClick={() =>
              void downloadDataProductBundle(product).catch(async (error) =>
                toast.error(await apiErrorMessage(error)),
              )
            }
            disabled={odps === null}
            data-testid="dp-download-bundle"
          >
            <FileArchive className="mr-1.5 size-4" aria-hidden />
            {t("dataProducts.odps.bundle")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
