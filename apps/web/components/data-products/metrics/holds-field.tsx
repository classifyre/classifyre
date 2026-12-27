"use client";

import { ChevronsUpDown, KeyRound, X } from "lucide-react";
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { TermLink } from "@/components/glossary/glossary-ui";
import { useTranslation } from "@/hooks/use-translation";
import type { GlossaryModelDto } from "@/lib/glossary-model";
import {
  EMPTY_TABLE,
  putTable,
  type SemanticPortDto,
  type Semantics,
  type SemanticsSuggestionsDto,
} from "@/lib/product-metrics";
import { OptionPicker } from "@/components/option-picker";

const NONE = "none";

/**
 * Which business object the rows of a table are, and which column is which of
 * its properties (docs/prd/semantic_layer/03 §5).
 */
export function HoldsField({
  table,
  semantics,
  model,
  suggested,
  onChange,
}: {
  table: SemanticPortDto;
  semantics: Semantics;
  model: GlossaryModelDto | null;
  suggested: SemanticsSuggestionsDto["holds"][number] | null;
  onChange: (next: Semantics) => void;
}) {
  const { t } = useTranslation();
  const { holds } = semantics.tables[table.id] ?? EMPTY_TABLE;
  const approved = (model?.objects ?? []).filter(
    (object) => object.status === "APPROVED",
  );
  const object = approved.find((one) => one.key === holds?.termKey);
  const put = (next: typeof holds) =>
    onChange(putTable(semantics, table.id, { holds: next }));
  // Nothing to choose from and nothing chosen: the glossary comes first.
  if (!holds && approved.length === 0) return null;
  const offered = suggested && suggested.termKey !== holds?.termKey;
  return (
    <div className="space-y-1.5" data-testid={`metric-holds-${table.name}`}>
      <Label id={`holds-${table.id}`}>
        {t("dataProducts.metrics.tablesView.holds")}
      </Label>
      <div className="flex items-center gap-1">
        <OptionPicker
          options={approved.map((one) => ({
            value: one.key,
            label: one.term,
            group: one.scheme?.name,
          }))}
          onPick={(termKey) =>
            put(
              suggested?.termKey === termKey
                ? { termKey, properties: suggested.properties }
                : { termKey, properties: {} },
            )
          }
          searchLabel={t("glossary.model.search")}
        >
          <Button
            type="button"
            variant="outline"
            className="h-9 min-w-0 flex-1 justify-between rounded-[4px] border-2 border-border font-normal"
            aria-labelledby={`holds-${table.id}`}
            data-testid={`metric-holds-pick-${table.name}`}
          >
            <span className="truncate">
              {object?.term ??
                holds?.termKey ??
                t("dataProducts.metrics.tablesView.holdsNone")}
            </span>
            <ChevronsUpDown
              className="size-4 text-muted-foreground"
              aria-hidden
            />
          </Button>
        </OptionPicker>
        {holds && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-9"
            aria-label={t("dataProducts.metrics.try.remove", {
              name: object?.term ?? holds.termKey,
            })}
            onClick={() => put(null)}
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      {offered && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            put({
              termKey: suggested.termKey,
              properties: suggested.properties,
            })
          }
          data-testid={`metric-holds-use-${table.name}`}
        >
          {t("dataProducts.metrics.tablesView.useHolds", {
            object: suggested.term,
          })}
        </Button>
      )}
      {!holds && (
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.metrics.tablesView.holdsHint")}
        </p>
      )}
      {holds && object && (
        <div className="space-y-2 pt-1">
          {object.properties
            .filter((property) => property.status === "APPROVED")
            .map((property) => (
              <div
                key={property.id}
                className="grid grid-cols-2 items-center gap-2"
              >
                <span className="flex min-w-0 items-center gap-1 text-sm">
                  {property.identifies && (
                    <KeyRound
                      className="size-3.5 shrink-0"
                      aria-label={t("glossary.property.identity")}
                    />
                  )}
                  <span className="truncate" title={property.readsAs}>
                    {property.label}
                  </span>
                </span>
                <Select
                  value={holds.properties[property.id] ?? NONE}
                  onValueChange={(column) => {
                    const { [property.id]: _before, ...rest } =
                      holds.properties;
                    put({
                      ...holds,
                      properties:
                        column === NONE
                          ? rest
                          : { ...rest, [property.id]: column },
                    });
                  }}
                >
                  <SelectTrigger
                    className="h-8 w-full rounded-[4px] border-2 border-border font-mono text-xs"
                    aria-label={property.label}
                    data-testid={`metric-holds-${table.name}-${property.name}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>
                      {t("dataProducts.metrics.tablesView.noColumn")}
                    </SelectItem>
                    {table.columns.map((column) => (
                      <SelectItem key={column.name} value={column.name}>
                        {column.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          <TermLink
            termKey={object.key}
            className="text-xs font-normal text-muted-foreground"
          >
            {t("semanticMap.openTerm")}
          </TermLink>
        </div>
      )}
    </div>
  );
}
