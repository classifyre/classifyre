"use client";

import * as React from "react";
import {
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
} from "@workspace/ui/components";

export interface WorkspaceOption {
  id: string;
  slug: string;
  name: string;
}

/**
 * Workspaces as a searchable drop-down, for things that reach several of them
 * (MCP tokens, webhooks). What nothing chosen means is the caller's to say, in
 * `placeholder` and `hint`.
 */
export function WorkspaceMultiSelect<W extends WorkspaceOption>({
  workspaces,
  value,
  onChange,
  disabled,
  placeholder,
  searchPlaceholder,
  noMatch,
  hint,
  testIdPrefix,
  trailing,
}: {
  workspaces: W[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder: string;
  searchPlaceholder: string;
  noMatch: string;
  hint?: React.ReactNode;
  /** `<prefix>-workspace-picker`, `<prefix>-workspace-option-<slug>`. */
  testIdPrefix: string;
  /** Something to show after a workspace's name (a state badge). */
  trailing?: (workspace: W) => React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <MultiSelect values={value} onValuesChange={onChange}>
        <MultiSelectTrigger
          className="h-auto min-h-9 w-full rounded-[4px] border-2 border-border"
          disabled={disabled || workspaces.length === 0}
          data-testid={`${testIdPrefix}-workspace-picker`}
        >
          <MultiSelectValue placeholder={placeholder} overflowBehavior="wrap" />
        </MultiSelectTrigger>
        <MultiSelectContent
          search={{ placeholder: searchPlaceholder, emptyMessage: noMatch }}
        >
          <MultiSelectGroup>
            {workspaces.map((workspace) => (
              <MultiSelectItem
                key={workspace.id}
                value={workspace.id}
                badgeLabel={workspace.name}
                data-testid={`${testIdPrefix}-workspace-option-${workspace.slug}`}
              >
                <span className="truncate">{workspace.name}</span>
                {trailing?.(workspace)}
              </MultiSelectItem>
            ))}
          </MultiSelectGroup>
        </MultiSelectContent>
      </MultiSelect>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
