"use client";

import { Plus } from "lucide-react";
import { Button } from "@workspace/ui/components";
import { OptionPicker } from "@/components/option-picker";
import { PickedChip } from "@/components/picked-chip";
import { useTranslation } from "@/hooks/use-translation";
import type { SemanticPortDto } from "@/lib/product-metrics";

/** The columns that identify one row of a table. */
export function KeyField({
  table,
  value,
  onChange,
}: {
  table: SemanticPortDto;
  value: readonly string[];
  onChange: (columns: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      data-testid={`metric-key-${table.name}`}
    >
      {value.map((column) => (
        <PickedChip
          key={column}
          removeLabel={t("dataProducts.metrics.try.remove", { name: column })}
          onRemove={() => onChange(value.filter((one) => one !== column))}
        >
          <code className="truncate text-xs">{column}</code>
        </PickedChip>
      ))}
      <OptionPicker
        options={table.columns
          .filter((column) => !value.includes(column.name))
          .map((column) => ({ value: column.name, label: column.name }))}
        onPick={(column) => onChange([...value, column])}
        searchLabel={t("dataProducts.metrics.editor.chooseColumn")}
      >
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-8"
          aria-label={t("dataProducts.metrics.editor.chooseColumn")}
          data-testid={`metric-key-add-${table.name}`}
        >
          <Plus className="size-4" aria-hidden />
        </Button>
      </OptionPicker>
    </div>
  );
}
