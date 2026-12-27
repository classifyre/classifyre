"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Loader2 } from "lucide-react";
import {
  Button,
  TableHead,
  TableHeader,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";

/**
 * The parts every list page's table is built from (assets, findings, Data
 * Products): a white sheet that scrolls under a sticky, frosted header;
 * column heads that sort or explain themselves; and a veil while the rows
 * are being read again. One definition, so the tables read as one design.
 */

/** A head cell's own background, so the sticky header hides the rows under it. */
export const dataTableHeadClass = "bg-white/95 dark:bg-card/95";

/** The scrolling sheet a list's `<Table>` sits on. */
export function DataTableScroll({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "max-h-[70vh] overflow-auto rounded-[4px] bg-white dark:bg-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The header row group, kept in view while the rows scroll. */
export function DataTableHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <TableHeader
      className={cn(
        "sticky top-0 z-20 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 dark:bg-card/95 dark:supports-[backdrop-filter]:bg-card/80",
        className,
      )}
    >
      {children}
    </TableHeader>
  );
}

/** A column head: its label, or the sort button / hint put in it. */
export function DataTableHead({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <TableHead className={cn(dataTableHeadClass, className)}>
      {children}
    </TableHead>
  );
}

/**
 * A column the list sorts by: clicking it sorts, clicking again turns the
 * order around. `direction` is null while another column sorts the list.
 */
export function SortHeadButton({
  label,
  direction,
  onClick,
  testId,
}: {
  label: string;
  direction: "asc" | "desc" | null;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-8 px-1.5 font-medium"
      onClick={onClick}
      aria-sort={
        direction === null
          ? undefined
          : direction === "asc"
            ? "ascending"
            : "descending"
      }
      data-testid={testId}
    >
      <span>{label}</span>
      {direction === null ? (
        <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
      ) : direction === "asc" ? (
        <ArrowUp className="h-3.5 w-3.5" />
      ) : (
        <ArrowDown className="h-3.5 w-3.5" />
      )}
    </Button>
  );
}

/** A column that does not sort: a small label that says more on hover. */
export function HintHead({ label, hint }: { label: string; hint?: string }) {
  const text = (
    <span className="cursor-default text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
      {label}
    </span>
  );
  if (!hint) return text;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{text}</TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

/** Over the rows while they are read again, so the old ones stay readable. */
export function DataTableUpdating({ label }: { label: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[4px] bg-background/45 backdrop-blur-[1px]">
      <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {label}
      </div>
    </div>
  );
}
