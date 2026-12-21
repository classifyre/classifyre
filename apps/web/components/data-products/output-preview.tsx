"use client";

import { TickedText } from "@/components/ticked-text";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Alert, AlertDescription } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  previewOutputPort,
  type ExternalPortSpecDto,
  type OutputPortPreviewDto,
  type ResultContractColumnDto,
} from "@/lib/data-products";
import { InheritedTag } from "./inherited-tag";

/**
 * What an output port would serve for this SQL, or for this table and its
 * columns (an external port), checked as it is typed.
 */
export function useOutputPreview(input: {
  enabled: boolean;
  sql: string;
  external?: ExternalPortSpecDto | null;
  productId?: string;
  owningGroupId?: string;
  existingPortId?: string;
  /** The columns the result table promises: checked with the SQL. */
  result?: ResultContractColumnDto[];
}) {
  const { enabled, sql, productId, owningGroupId, existingPortId } = input;
  const resultKey = input.result?.length ? JSON.stringify(input.result) : "";
  // Compared by value: a new object with the same choice asks nothing again.
  const externalKey = input.external ? JSON.stringify(input.external) : "";
  const [preview, setPreview] = useState<OutputPortPreviewDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || (!sql.trim() && !externalKey)) {
      setPreview(null);
      setError(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      previewOutputPort({
        ...(externalKey
          ? { external: JSON.parse(externalKey) as ExternalPortSpecDto }
          : { sqlDefinition: sql }),
        dataProductId: productId,
        owningGroupId: owningGroupId || undefined,
        existingPortId,
        ...(resultKey
          ? { result: JSON.parse(resultKey) as ResultContractColumnDto[] }
          : {}),
      })
        .then((next) => {
          if (alive) setPreview(next);
        })
        .catch(async (err) => {
          const message = await apiErrorMessage(err);
          if (!alive) return;
          setPreview(null);
          setError(message);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled, sql, externalKey, productId, owningGroupId, existingPortId, resultKey]);

  return { preview, loading, error };
}

/** Problems, approvals still missing, and the columns with their protection. */
export function OutputPreview({
  preview,
  loading,
  error,
  children,
  descriptions,
}: ReturnType<typeof useOutputPreview> & {
  children?: React.ReactNode;
  /** What each column means, from the result table, by name. */
  descriptions?: Readonly<Record<string, string>>;
}) {
  const { t } = useTranslation();
  const describe = (name: string) => {
    if (!descriptions) return undefined;
    const key = Object.keys(descriptions).find(
      (k) => k.toLowerCase() === name.toLowerCase(),
    );
    return key ? descriptions[key] : undefined;
  };
  return (
    <div className="space-y-2" data-testid="dp-output-preview">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <ShieldCheck className="size-3.5" aria-hidden />
          {t("dataProducts.publish.previewHeading")}
        </span>
        {loading && (
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
        )}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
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

      {preview && (preview.warnings?.length ?? 0) > 0 && (
        <Alert data-testid="dp-preview-warnings">
          <AlertTriangle className="size-4" />
          <AlertDescription>
            <ul className="space-y-1 text-xs">
              {preview.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {preview && preview.problems.length > 0 && (
        <Alert variant="destructive" data-testid="dp-preview-problems">
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              {preview.problems.map((problem) => (
                <li key={problem}>
                  <TickedText text={problem} />
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {children}

      {preview && preview.columns.length > 0 && (
        <div className="space-y-1 pt-1">
          <p className="text-[11px] font-semibold">
            {t("dataProducts.publish.columnsPreview")} ({preview.columns.length})
          </p>
          <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-[4px] border border-border text-xs">
            {preview.columns.map((col) => (
              <div
                key={col.name}
                className="flex items-center justify-between gap-2 px-2 py-1"
                data-testid={`dp-preview-column-${col.name}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-mono">{col.name}</span>
                  {describe(col.name) && (
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {describe(col.name)}
                    </span>
                  )}
                </span>
                {col.floor ? (
                  <InheritedTag
                    floor={col.floor}
                    from={col.from}
                    traced={col.traced}
                  />
                ) : (
                  <span className="text-[10px] text-muted-foreground">
                    {t("dataProducts.publish.inClear")}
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
      {preview?.needsConsent && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="size-3.5 shrink-0" aria-hidden />
          {t("dataProducts.publish.needsConsent")}
        </p>
      )}
    </div>
  );
}
