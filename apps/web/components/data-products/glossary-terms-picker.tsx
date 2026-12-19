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
import { TermKindBadge } from "@/components/glossary/glossary-ui";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductGlossaryTermDto } from "@/lib/data-products";
import {
  listTerms,
  lookupTerms,
  saveTerm,
  semanticErrorMessage,
  type LookupHit,
  type TermKind,
} from "@/lib/semantic-api";

type TermOption = DataProductGlossaryTermDto & {
  kind?: TermKind;
  schemeName?: string | null;
};

/**
 * Multi-select glossary terms (concepts and entities) for a Data Product,
 * matching DomainPicker's UX: searches the glossary as you type and lets
 * editors create a new term inline.
 */
export function GlossaryTermsPicker({
  id,
  value,
  onChange,
  disabled = false,
  testId = "dp-glossary-terms",
}: {
  id?: string;
  value: DataProductGlossaryTermDto[];
  onChange: (next: DataProductGlossaryTermDto[]) => void;
  disabled?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  const canCreate = useCan("glossary.edit");
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [initial, setInitial] = React.useState<TermOption[]>([]);
  const [hits, setHits] = React.useState<TermOption[] | null>(null);
  const [started, setStarted] = React.useState<TermOption[]>([]);

  React.useEffect(() => {
    if (!open || initial.length > 0) return;
    let active = true;
    setLoading(true);
    listTerms({ status: ["APPROVED", "DRAFT"], take: 30 })
      .then((res) => {
        if (!active) return;
        setInitial(
          res.terms.map((item) => ({
            id: item.id,
            key: item.key,
            term: item.term,
            kind: item.kind,
            schemeName: item.scheme?.name ?? null,
          })),
        );
      })
      .catch(() => {
        if (active) setInitial([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, initial.length]);

  React.useEffect(() => {
    const query = search.trim();
    if (!query) {
      setHits(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      lookupTerms(query, { limit: 15 })
        .then((found: LookupHit[]) => {
          if (!active) return;
          setHits(
            found
              .filter((hit) => hit.status !== "DEPRECATED")
              .map((hit) => ({
                id: hit.id,
                key: hit.key,
                term: hit.term,
                kind: hit.kind,
                schemeName: hit.scheme?.name ?? null,
              })),
          );
        })
        .catch(() => {
          if (active) setHits([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search]);

  const options = React.useMemo(() => {
    const byId = new Map<string, TermOption>();
    const source = hits ?? [...initial, ...started, ...value];
    for (const item of source) {
      byId.set(item.id, item);
    }
    return [...byId.values()];
  }, [hits, initial, started, value]);

  const name = search.trim().replace(/\s+/g, " ");
  const exists = options.some(
    (item) => item.term.toLowerCase() === name.toLowerCase(),
  );
  const has = (item: DataProductGlossaryTermDto) =>
    value.some((selected) => selected.id === item.id);
  const toggle = (item: DataProductGlossaryTermDto) =>
    onChange(
      has(item)
        ? value.filter((selected) => selected.id !== item.id)
        : [...value, { id: item.id, key: item.key, term: item.term }],
    );

  const create = async () => {
    if (!name) return;
    setCreating(true);
    try {
      const saved = await saveTerm({ term: name, kind: "CONCEPT" });
      const created: TermOption = {
        id: saved.id,
        key: saved.key,
        term: saved.term,
        kind: saved.kind,
      };
      setStarted((list) => [...list, created]);
      if (!has(created)) {
        onChange([...value, { id: created.id, key: created.key, term: created.term }]);
      }
      setSearch("");
      toast.success(t("dataProducts.glossaryTerms.created", { name: created.term }));
    } catch (err) {
      toast.error(semanticErrorMessage(err, t("glossary.actionFailed")));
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
              {t("dataProducts.glossaryTerms.placeholder")}
            </span>
          ) : (
            <span className="flex min-w-0 flex-wrap gap-1.5">
              {value.map((term) => (
                <Badge
                  key={term.id}
                  variant="outline"
                  className="gap-1 rounded-[4px]"
                >
                  {term.term}
                  {!disabled && (
                    <X
                      className="size-3 cursor-pointer"
                      aria-hidden
                      onClick={(event) => {
                        event.stopPropagation();
                        toggle(term);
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
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={t(
              canCreate
                ? "dataProducts.glossaryTerms.searchOrCreate"
                : "dataProducts.glossaryTerms.search",
            )}
            data-testid={`${testId}-search`}
          />
          <CommandList>
            {loading && (
              <div className="flex items-center justify-center py-3 text-xs text-muted-foreground">
                <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                {t("common.loading")}
              </div>
            )}
            {!loading && options.length === 0 && !(canCreate && name) && (
              <CommandEmpty>
                {t(
                  canCreate
                    ? "dataProducts.glossaryTerms.emptyCreate"
                    : "dataProducts.glossaryTerms.empty",
                )}
              </CommandEmpty>
            )}
            {options.length > 0 && (
              <CommandGroup>
                {options.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`${item.term} ${item.key}`}
                    onSelect={() => toggle(item)}
                    data-testid={`${testId}-option-${item.key}`}
                  >
                    <Check
                      className={cn("mr-1.5 size-4 shrink-0", !has(item) && "opacity-0")}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{item.term}</span>
                    {item.kind === "ENTITY" && (
                      <TermKindBadge kind={item.kind} />
                    )}
                    {item.schemeName && (
                      <span className="ml-1.5 shrink-0 truncate text-[10px] text-muted-foreground">
                        {item.schemeName}
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {canCreate && name && !exists && (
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
                  {t("dataProducts.glossaryTerms.create", { name })}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
