"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Pencil, Plus, Search, Shapes, X } from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@workspace/ui/components";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import {
  MICRO_LABEL,
  SchemeChip,
  TermStatusBadge,
  useTermHref,
} from "@/components/glossary/glossary-ui";
import { TermEditorDialog } from "@/components/glossary/term-editor-dialog";
import { LoadFailed } from "@/components/load-failed";
import { PanelCard } from "@/components/panel-card";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import {
  getHeldObjects,
  getModel,
  holdersByTerm,
  MAX_DRAWN_OBJECTS,
  searchObjects,
  type GlossaryModelDto,
  type HeldObjectDto,
  type ModelObjectDto,
} from "@/lib/glossary-model";
import {
  getTerm,
  listSchemes,
  semanticErrorMessage,
  type Scheme,
  type Term,
} from "@/lib/semantic-api";
import { GlossaryImportDialog } from "../glossary-import-dialog";
import { ModelList } from "./model-list";
import { HeldBy, PropertyStatus } from "./model-words";
import { PropertyDialog, type PropertyDraft } from "./property-dialog";

const ModelCanvas = dynamic(
  () => import("./model-canvas").then((module) => module.ModelCanvas),
  { ssr: false, loading: () => <Skeleton className="h-full w-full" /> },
);

const ALL = "all";
type Shape = "drawing" | "list";

const param = (key: string) =>
  typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.search).get(key);

/**
 * The glossary's business objects, their properties and where they are held
 * (05 §3): a drawing, or the same as a list.
 */
export function ModelView({
  layoutSwitch,
  refreshKey = 0,
  onChanged,
  className,
}: {
  /** The switch between the views of the map. */
  layoutSwitch: React.ReactNode;
  refreshKey?: number;
  onChanged?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const termHref = useTermHref();
  const canEdit = useCan("glossary.edit");
  const phone = useIsMobile();
  const [schemes, setSchemes] = React.useState<Scheme[]>([]);
  const [scheme, setScheme] = React.useState<string>(() => {
    const [first, more] = (param("schemes") ?? "").split(",");
    return first && !more ? first : ALL;
  });
  const [chosen, setChosen] = React.useState<Shape | null>(() => {
    const as = param("as");
    return as === "list" || as === "drawing" ? as : null;
  });
  const [query, setQuery] = React.useState("");
  const [selectedKey, setSelectedKey] = React.useState(() => param("concept"));
  const [model, setModel] = React.useState<GlossaryModelDto | null>(null);
  const [held, setHeld] = React.useState<HeldObjectDto[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [round, setRound] = React.useState(0);
  const [editor, setEditor] = React.useState<{ term: Term | null } | null>(
    null,
  );
  const [importOpen, setImportOpen] = React.useState(false);
  const [property, setProperty] = React.useState<PropertyDraft | null>(null);
  const shape = chosen ?? (phone ? "list" : "drawing");

  React.useEffect(() => {
    let alive = true;
    listSchemes()
      .then((found) => alive && setSchemes(found))
      .catch(() => undefined);
    getHeldObjects()
      .then((found) => alive && setHeld(found))
      // Somebody without Data Products still sees the model.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [refreshKey, round]);

  React.useEffect(() => {
    let alive = true;
    setError(null);
    getModel(scheme === ALL ? null : scheme)
      .then((found) => alive && setModel(found))
      .catch(
        (cause) =>
          alive &&
          setError(semanticErrorMessage(cause, t("semanticMap.loadFailed"))),
      );
    return () => {
      alive = false;
    };
  }, [scheme, refreshKey, round, t]);

  // A link opens the same view on the same object.
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const put = (key: string, value: string | null) =>
      value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    put("layout", "model");
    put("schemes", scheme === ALL ? null : scheme);
    put("concept", selectedKey);
    put("as", chosen);
    window.history.replaceState(null, "", url.toString());
  }, [scheme, selectedKey, chosen]);

  const objects = React.useMemo(
    () => searchObjects(model?.objects ?? [], query),
    [model, query],
  );
  const holders = React.useMemo(() => holdersByTerm(held), [held]);
  const selected =
    model?.objects.find((object) => object.key === selectedKey) ?? null;
  const reload = () => {
    setRound((now) => now + 1);
    onChanged?.();
  };
  const select = (id: string | null) =>
    setSelectedKey(objects.find((object) => object.id === id)?.key ?? null);

  async function edit(object: ModelObjectDto) {
    try {
      setEditor({ term: await getTerm(object.id) });
    } catch (cause) {
      toast.error(semanticErrorMessage(cause, t("glossary.actionFailed")));
    }
  }

  const add = () => setEditor({ term: null });
  const tooMany = objects.length > MAX_DRAWN_OBJECTS;

  return (
    <>
      <PanelCard
        className={cn(
          "flex flex-col overflow-hidden p-0 sm:p-0",
          className ?? "h-[720px]",
        )}
      >
        <div className="flex flex-wrap items-center gap-2 border-b-2 border-border px-4 py-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("glossary.model.search")}
              aria-label={t("glossary.model.search")}
              className="h-7 w-[200px] rounded-[4px] border-2 border-border pl-7 text-xs"
              data-testid="model-search"
            />
          </div>
          <Select
            value={scheme}
            onValueChange={(next) => {
              setScheme(next);
              setSelectedKey(null);
            }}
          >
            <SelectTrigger
              className="w-[180px] rounded-[4px] border-2 border-border text-xs data-[size=default]:h-7"
              aria-label={t("glossary.columns.scheme")}
              data-testid="model-scheme"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("glossary.allSchemes")}</SelectItem>
              {schemes.map((one) => (
                <SelectItem key={one.id} value={one.id}>
                  {one.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {model && (
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {t("glossary.model.count", {
                count: objects.length.toLocaleString(),
              })}
            </span>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div
              className="flex rounded-[4px] border-2 border-border"
              role="radiogroup"
              aria-label={t("glossary.model.shape")}
            >
              {(["drawing", "list"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={shape === value}
                  onClick={() => setChosen(value)}
                  className={cn(
                    "px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
                    shape === value
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-muted",
                  )}
                  data-testid={`model-as-${value}`}
                >
                  {t(`glossary.model.shapes.${value}`)}
                </button>
              ))}
            </div>
            {layoutSwitch}
            {canEdit && (
              <Button
                size="sm"
                className="h-7 rounded-[4px] text-xs"
                onClick={add}
                data-testid="model-add"
              >
                <Plus className="size-3.5" aria-hidden />
                {t("glossary.model.add")}
              </Button>
            )}
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <div className="min-w-0 flex-1">
            {error ? (
              <div className="p-4">
                <LoadFailed message={error} onRetry={reload} />
              </div>
            ) : !model ? (
              <Skeleton className="h-full w-full" />
            ) : model.objects.length === 0 ? (
              <EmptyState
                icon={Shapes}
                title={
                  scheme === ALL
                    ? t("glossary.model.empty")
                    : t("glossary.model.emptyScheme")
                }
                description={t("glossary.model.emptyHint")}
                action={
                  canEdit
                    ? { label: t("glossary.model.add"), onClick: add }
                    : undefined
                }
                secondaryAction={
                  canEdit
                    ? {
                        label: t("glossary.import.title"),
                        onClick: () => setImportOpen(true),
                      }
                    : undefined
                }
              />
            ) : objects.length === 0 ? (
              <EmptyState
                icon={Search}
                title={t("semanticMap.noMatches")}
                description={t("glossary.model.noMatchHint")}
              />
            ) : shape === "list" ? (
              <ModelList objects={objects} holders={holders} />
            ) : tooMany ? (
              <EmptyState
                icon={Shapes}
                title={t("glossary.model.tooMany", {
                  count: objects.length.toLocaleString(),
                })}
                description={t("glossary.model.tooManyHint")}
                action={{
                  label: t("glossary.model.asList"),
                  onClick: () => setChosen("list"),
                }}
              />
            ) : (
              <ModelCanvas
                objects={objects}
                selectedId={selected?.id ?? null}
                editable={canEdit}
                onSelect={select}
                onOpen={(object) => router.push(termHref(object.key))}
                onConnect={(from, to) =>
                  setProperty({ object: from, value: to })
                }
              />
            )}
          </div>
          {selected && shape === "drawing" && !tooMany && (
            <ObjectRail
              object={selected}
              held={holders.get(selected.key) ?? []}
              href={termHref(selected.key)}
              canEdit={canEdit}
              onEdit={() => void edit(selected)}
              onAddProperty={() => setProperty({ object: selected })}
              onClose={() => setSelectedKey(null)}
            />
          )}
        </div>
      </PanelCard>
      <TermEditorDialog
        open={!!editor}
        onOpenChange={(open) => !open && setEditor(null)}
        term={editor?.term ?? null}
        defaultModelKind="OBJECT"
        defaultSchemeId={scheme === ALL ? null : scheme}
        onSaved={(term) => {
          toast.success(t("glossary.saved"));
          setSelectedKey(term.modelKind === "OBJECT" ? term.key : null);
          reload();
        }}
      />
      <GlossaryImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        initialFormat="ossie"
        onImported={() => {
          reload();
          onChanged?.();
        }}
      />
      <PropertyDialog
        draft={property}
        onClose={() => setProperty(null)}
        onSaved={reload}
      />
    </>
  );
}

function ObjectRail({
  object,
  held,
  href,
  canEdit,
  onEdit,
  onAddProperty,
  onClose,
}: {
  object: ModelObjectDto;
  held: readonly HeldObjectDto[];
  href: string;
  canEdit: boolean;
  onEdit: () => void;
  onAddProperty: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <aside
      className="w-80 max-w-full shrink-0 space-y-4 overflow-y-auto border-l-2 border-border bg-card p-4"
      data-testid="model-rail"
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">
            {object.term}
          </h2>
          <Button
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TermStatusBadge status={object.status} />
          <SchemeChip scheme={object.scheme} />
        </div>
        {object.definition && <p className="text-sm">{object.definition}</p>}
        {!object.identified && (
          <p className="text-sm text-muted-foreground">
            {t("glossary.property.notIdentified", { object: object.term })}
          </p>
        )}
      </div>
      <section className="space-y-1.5">
        <h3 className={MICRO_LABEL}>
          {t("glossary.model.columns.properties")}
        </h3>
        {object.properties.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("glossary.property.none")}
          </p>
        )}
        <ul className="space-y-1 text-sm">
          {object.properties.map((property) => (
            <li
              key={`${property.id}:${property.from?.id ?? ""}`}
              className="flex flex-wrap items-center gap-2"
            >
              {property.readsAs}
              {property.status === "DRAFT" && (
                <PropertyStatus status={property.status} />
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-1.5">
        <h3 className={MICRO_LABEL}>{t("glossary.model.columns.heldBy")}</h3>
        {held.length ? (
          <HeldBy held={held} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("glossary.model.heldByNone")}
          </p>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={href}>
            <ExternalLink className="size-3.5" aria-hidden />
            {t("semanticMap.openTerm")}
          </Link>
        </Button>
        {canEdit && (
          <>
            <Button size="sm" variant="outline" onClick={onEdit}>
              <Pencil className="size-3.5" aria-hidden />
              {t("glossary.edit")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={onAddProperty}
              data-testid="model-add-property"
            >
              <Plus className="size-3.5" aria-hidden />
              {t("glossary.property.add")}
            </Button>
          </>
        )}
      </div>
    </aside>
  );
}
