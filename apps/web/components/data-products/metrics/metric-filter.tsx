"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  Button,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { OptionPicker, type PickerOption } from "@/components/option-picker";
import { useTranslation } from "@/hooks/use-translation";
import {
  CONDITION_OPS,
  filterValue,
  type ConditionOp,
  type MetricQuestion,
  type QuestionColumn,
} from "@/lib/product-metrics";

type Filter = MetricQuestion["filters"][number];

const takesList = (op: ConditionOp) => op === "in" || op === "not_in";
const takesNothing = (op: ConditionOp) => op.startsWith("is_");

/** A condition being written or changed: column, comparison, value. */
export function MetricFilterPopover({
  columns,
  options,
  filter,
  onSave,
  children,
}: {
  columns: readonly QuestionColumn[];
  /** The same columns to pick from, with the reason why one cannot be. */
  options: readonly PickerOption[];
  /** The condition to change; a new one when left out. */
  filter?: Filter;
  onSave: (filter: Filter) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [ref, setRef] = useState("");
  const [op, setOp] = useState<ConditionOp>("in");
  const [text, setText] = useState("");
  const column = columns.find((one) => one.ref === ref);
  const values = takesNothing(op)
    ? []
    : (takesList(op) ? text.split(",") : [text])
        .filter((part) => part.trim())
        .map((part) => filterValue(column?.type ?? "", part));

  const show = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setRef(filter?.column ?? "");
    setOp((filter?.op as ConditionOp | undefined) ?? "in");
    setText((filter?.values ?? []).map(String).join(", "));
  };
  const pick = (next: string) => {
    const from = column?.isDate ?? false;
    const to = columns.find((one) => one.ref === next)?.isDate ?? false;
    setRef(next);
    // Dates are asked for by a beginning or an end, other columns by value.
    if (from !== to || !ref) setOp(to ? "gte" : "in");
    if (from !== to) setText("");
  };

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)]" align="start">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSave({ column: ref, op, values });
            setOpen(false);
          }}
        >
          <div className="space-y-1.5">
            <Label>{t("dataProducts.metrics.try.filterColumn")}</Label>
            <OptionPicker
              options={options}
              searchLabel={t("dataProducts.metrics.editor.chooseColumn")}
              onPick={pick}
            >
              <Button
                type="button"
                variant="outline"
                className="h-9 w-full justify-between rounded-[4px] border-2 font-normal"
                aria-label={t("dataProducts.metrics.try.filterColumn")}
                data-testid="metric-try-filter-column"
              >
                <span className="truncate">
                  {column
                    ? `${column.tableLabel}: ${column.label}`
                    : t("dataProducts.metrics.editor.chooseColumn")}
                </span>
                <ChevronDown className="size-4 opacity-60" aria-hidden />
              </Button>
            </OptionPicker>
          </div>
          <div className="space-y-1.5">
            <Label>{t("dataProducts.metrics.try.filterOp")}</Label>
            <Select
              value={op}
              onValueChange={(next) => setOp(next as ConditionOp)}
            >
              <SelectTrigger
                className="w-full rounded-[4px] border-2 border-border"
                aria-label={t("dataProducts.metrics.try.filterOp")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONDITION_OPS.map((one) => (
                  <SelectItem key={one} value={one}>
                    {t(`dataProducts.metrics.op.${one}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!takesNothing(op) && (
            <div className="space-y-1.5">
              <Label htmlFor="metric-try-filter-value">
                {t("dataProducts.metrics.editor.value")}
              </Label>
              <Input
                id="metric-try-filter-value"
                type={column?.isDate && !takesList(op) ? "date" : "text"}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="rounded-[4px] border-2 border-border"
                data-testid="metric-try-filter-value"
              />
              {takesList(op) && (
                <p className="text-xs text-muted-foreground">
                  {t("dataProducts.metrics.editor.valuesHint")}
                </p>
              )}
            </div>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={!column || (!takesNothing(op) && values.length === 0)}
            data-testid="metric-try-filter-add"
          >
            {filter
              ? t("dataProducts.metrics.try.changeThis")
              : t("dataProducts.metrics.try.addThis")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
