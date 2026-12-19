"use client";

import * as React from "react";
import { Check, ChevronsUpDown, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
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
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  createDataProductDomain,
  type DataProductGlossaryTermDto,
} from "@/lib/data-products";

type Domain = DataProductGlossaryTermDto;

/**
 * The domains a product belongs to: terms of the glossary's "Domains" scheme.
 * Several can be picked, the first is the main one; a name that does not exist
 * yet is started right here and lives in the glossary from then on.
 */
export function DomainPicker({
  id,
  value,
  onChange,
  domains,
  canCreate,
  disabled = false,
  testId = "dp-domain",
}: {
  id?: string;
  value: Domain[];
  onChange: (next: Domain[]) => void;
  domains: readonly Domain[];
  canCreate: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  /** Started here, and not in the list that was loaded with the page. */
  const [started, setStarted] = React.useState<Domain[]>([]);

  const all = React.useMemo(() => {
    const byId = new Map<string, Domain>();
    for (const domain of [...domains, ...started, ...value]) {
      byId.set(domain.id, domain);
    }
    return [...byId.values()].sort((a, b) => a.term.localeCompare(b.term));
  }, [domains, started, value]);

  const name = search.trim().replace(/\s+/g, " ");
  const exists = all.some((d) => d.term.toLowerCase() === name.toLowerCase());
  const has = (domain: Domain) => value.some((v) => v.id === domain.id);
  const toggle = (domain: Domain) =>
    onChange(
      has(domain)
        ? value.filter((v) => v.id !== domain.id)
        : [...value, domain],
    );

  const create = async () => {
    setCreating(true);
    try {
      const domain = await createDataProductDomain(name);
      setStarted((list) => [...list, domain]);
      if (!has(domain)) onChange([...value, domain]);
      setSearch("");
      toast.success(t("dataProducts.domains.created", { name: domain.term }));
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-auto min-h-9 w-full justify-between gap-2 px-3 py-1.5 font-normal"
          data-testid={testId}
        >
          {value.length === 0 ? (
            <span className="text-muted-foreground">
              {t("dataProducts.domains.placeholder")}
            </span>
          ) : (
            <span className="flex min-w-0 flex-wrap gap-1.5">
              {value.map((domain) => (
                <Badge
                  key={domain.id}
                  variant="outline"
                  className="gap-1 rounded-[4px]"
                >
                  {domain.term}
                  {!disabled && (
                    // The trigger is a button already; the list below does the
                    // same for the keyboard.
                    <X
                      className="size-3 cursor-pointer"
                      aria-hidden
                      onClick={(event) => {
                        event.stopPropagation();
                        toggle(domain);
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                    />
                  )}
                </Badge>
              ))}
            </span>
          )}
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0"
      >
        <Command>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={t(
              canCreate
                ? "dataProducts.domains.searchOrCreate"
                : "dataProducts.domains.search",
            )}
            data-testid={`${testId}-search`}
          />
          <CommandList>
            {!(canCreate && name) && (
              <CommandEmpty>
                {t(
                  canCreate
                    ? "dataProducts.domains.emptyCreate"
                    : "dataProducts.domains.empty",
                )}
              </CommandEmpty>
            )}
            <CommandGroup>
              {all.map((domain) => (
                <CommandItem
                  key={domain.id}
                  value={`${domain.term} ${domain.key}`}
                  onSelect={() => toggle(domain)}
                  data-testid={`${testId}-option-${domain.key}`}
                >
                  <Check
                    className={cn("mr-1.5 size-4", !has(domain) && "opacity-0")}
                    aria-hidden
                  />
                  {domain.term}
                </CommandItem>
              ))}
            </CommandGroup>
            {canCreate && name && !exists && (
              // Its own group: cmdk hides a group in which nothing matches.
              <CommandGroup forceMount>
                <CommandItem
                  forceMount
                  value={`create ${name}`}
                  disabled={creating}
                  onSelect={() => void create()}
                  data-testid={`${testId}-create`}
                >
                  {creating ? (
                    <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                  ) : (
                    <Plus className="mr-1.5 size-4" aria-hidden />
                  )}
                  {t("dataProducts.domains.create", { name })}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
