"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { siMarkdown, siPython } from "simple-icons";
import { simpleIconComponent } from "@workspace/ui/components/simple-icon";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";

// The cell types are Python and Markdown, so they get those marks rather
// than a generic code/text glyph.
export const PythonIcon = simpleIconComponent(siPython);
export const MarkdownIcon = simpleIconComponent(siMarkdown);

export interface CellToolbarProps {
  cellId: string;
  disabled?: boolean;
  deletable?: boolean;
  /** Why delete is unavailable, shown on the disabled control. */
  undeletableReason?: string;
  onDelete: () => void;
  onDuplicate: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** Controls of this kind of cell only, before the shared ones. */
  children?: React.ReactNode;
}

export function CellButton({
  icon: Icon,
  label,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "variant"> & {
  icon: LucideIcon;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        "size-7 rounded-[4px] text-muted-foreground hover:text-foreground",
        className,
      )}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon className="size-3.5" aria-hidden />
    </Button>
  );
}

/**
 * The controls that belong to one cell, in its header.
 *
 * Always there rather than revealed on hover: they are the only way to reorder
 * a notebook with a mouse, and a control found only by hovering is one most
 * people never find. They stay quiet until the pointer comes near instead.
 */
export function CellToolbar({
  cellId,
  disabled = false,
  deletable = true,
  undeletableReason,
  onDelete,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  children,
}: CellToolbarProps) {
  const { t } = useTranslation();
  return (
    <div
      className="flex shrink-0 items-center"
      data-testid={`cell-toolbar-${cellId}`}
    >
      {children}
      <CellButton
        icon={ChevronUp}
        label={t("notebook.moveUp")}
        onClick={onMoveUp}
        disabled={disabled || !onMoveUp}
        data-testid={`move-up-${cellId}`}
      />
      <CellButton
        icon={ChevronDown}
        label={t("notebook.moveDown")}
        onClick={onMoveDown}
        disabled={disabled || !onMoveDown}
        data-testid={`move-down-${cellId}`}
      />
      <CellButton
        icon={Copy}
        label={t("notebook.duplicateCell")}
        onClick={onDuplicate}
        disabled={disabled}
        data-testid={`duplicate-${cellId}`}
      />
      <CellButton
        icon={Trash2}
        label={undeletableReason ?? t("notebook.deleteCell")}
        className="hover:text-destructive"
        onClick={onDelete}
        disabled={disabled || !deletable}
        data-testid={`delete-cell-${cellId}`}
      />
    </div>
  );
}

/**
 * The place between two cells: a line, and what can be put there. It stands
 * where the new cell will, so nobody has to work out what "below" means.
 */
export function InsertBar({
  afterId,
  onAdd,
}: {
  afterId: string;
  onAdd: (type: "code" | "markdown") => void;
}) {
  const { t } = useTranslation();
  const button =
    "flex h-6 items-center gap-1 rounded-[4px] px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <div className="group/insert flex h-8 items-center gap-1">
      <span className="h-px flex-1 bg-transparent transition-colors group-focus-within/insert:bg-border group-hover/insert:bg-border" />
      <button
        type="button"
        className={button}
        onClick={() => onAdd("code")}
        aria-label={t("notebook.addCodeBelow")}
        title={t("notebook.addCodeBelow")}
        data-testid={`add-code-below-${afterId}`}
      >
        <Plus className="size-3" aria-hidden />
        {t("notebook.addCode")}
      </button>
      <button
        type="button"
        className={button}
        onClick={() => onAdd("markdown")}
        aria-label={t("notebook.addMarkdownBelow")}
        title={t("notebook.addMarkdownBelow")}
        data-testid={`add-markdown-below-${afterId}`}
      >
        <Plus className="size-3" aria-hidden />
        {t("notebook.addMarkdown")}
      </button>
      <span className="h-px flex-1 bg-transparent transition-colors group-focus-within/insert:bg-border group-hover/insert:bg-border" />
    </div>
  );
}
