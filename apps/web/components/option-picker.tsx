"use client";

import { useState, type ReactNode } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

export interface PickerOption {
  value: string;
  label: string;
  /** Under which heading it stands: a column's table. */
  group?: string;
  /** Why it cannot be picked. It stays in the list, so nobody searches it. */
  disabledReason?: string | null;
}

/** Searches a list and picks one; `children` is the button that opens it. */
export function OptionPicker({
  options,
  onPick,
  searchLabel,
  emptyLabel,
  children,
}: {
  options: readonly PickerOption[];
  onPick: (value: string) => void;
  searchLabel: string;
  /** Said when nothing matches; the shared words when left out. */
  emptyLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const groups = [...new Set(options.map((option) => option.group ?? ""))];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        className="w-80 max-w-[calc(100vw-2rem)] p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder={searchLabel} aria-label={searchLabel} />
          <CommandList>
            <CommandEmpty>
              {emptyLabel ?? t("common.nothingFound")}
            </CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group} heading={group || undefined}>
                {options
                  .filter((option) => (option.group ?? "") === group)
                  .map((option) => (
                    <CommandItem
                      key={option.value}
                      value={`${option.label} ${option.value}`}
                      disabled={Boolean(option.disabledReason)}
                      onSelect={() => {
                        onPick(option.value);
                        setOpen(false);
                      }}
                      data-testid={`pick-${option.value}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{option.label}</span>
                        {option.disabledReason && (
                          <span className="block text-xs">
                            {option.disabledReason}
                          </span>
                        )}
                      </span>
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
