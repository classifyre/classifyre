"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";

import { useTranslation } from "@/hooks/use-translation";

/**
 * The search box on top of the workspace directory and the category pages:
 * the same box the other lists use (a `@workspace/ui` Input behind a search
 * icon), plus a clear button while something is typed. The matching itself is
 * `filterWorkspaces`, on the client.
 */
export function WorkspaceSearch({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        placeholder={t("workspaces.searchPlaceholder")}
        aria-label={t("workspaces.searchLabel")}
        autoComplete="off"
        data-testid="workspace-search"
        className="h-10 rounded-[4px] border-2 border-border pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onChange("")}
          aria-label={t("workspaces.searchClear")}
          data-testid="workspace-search-clear"
          className="absolute right-1 top-1/2 size-7 -translate-y-1/2"
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}
