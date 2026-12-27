"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  BookOpen,
  Check,
  ChevronRight,
  FileSearch,
  GitMerge,
  Loader2,
  Map as MapIcon,
  Package,
  Pencil,
  RotateCcw,
  Undo2,
  Waypoints,
} from "lucide-react";
import Link from "next/link";
import {
  Badge,
  Button,
  EmptyState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import {
  useDocumentView,
  useEntityDocumentTitle,
} from "@/components/document-title-updater";
import {
  MICRO_LABEL,
  SchemeChip,
  TermKindBadge,
  TermLink,
  TermStatusBadge,
  useTermHref,
} from "@/components/glossary/glossary-ui";
import { EntityPanel, MergeEntityDialog } from "@/components/glossary/entity-sections";
import { ModelKindBadge } from "@/components/glossary/model/model-words";
import {
  TermProperties,
  UsedByProperties,
} from "@/components/glossary/model/term-properties";
import { TermEditorDialog } from "@/components/glossary/term-editor-dialog";
import {
  FindInTextDialog,
  TermBindings,
  TermCasesAndWatches,
  TermEvidence,
  TermRelations,
  TermUsageStrip,
} from "@/components/glossary/term-sections";
import { useTranslation } from "@/hooks/use-translation";
import { termTabOf, type TermTab } from "@/lib/glossary-tabs";
import { mapHref } from "@/lib/map-overlay";
import { useNsPath } from "@/lib/ns-path";
import type { TranslationKey } from "@/i18n";
import {
  approveTerm,
  deprecateTerm,
  getTerm,
  getTermActivity,
  getTermUsage,
  reinstateTerm,
  semanticErrorMessage,
  unapproveTerm,
  type TermActivity,
  type TermDetail,
  type TermUsage,
} from "@/lib/semantic-api";
import { useStaticRouteParam } from "@/lib/use-route-id";
import { ActorChip } from "@/components/actor-chip";
import { ChangedBy } from "@/components/audit-history";
import { useDataProducts } from "@/lib/data-products";
import { PageHeading } from "@/components/page-title";

// The canvas measures the DOM: client-only, loaded when the overview opens.
const ExploreWorkspace = dynamic(
  () => import("@/components/explore/explore-workspace").then((m) => m.ExploreWorkspace),
  { ssr: false },
);

function Labels({ term }: { term: TermDetail }) {
  const { t } = useTranslation();
  const groups: Array<[TranslationKey, string[], string]> = [
    ["glossary.term.aliases" as TranslationKey, term.aliases, ""],
    ["glossary.term.codes" as TranslationKey, term.codes, "font-mono"],
    ["glossary.term.hiddenAliases" as TranslationKey, term.hiddenAliases, ""],
    ["glossary.term.proposedAliases" as TranslationKey, term.proposedAliases, ""],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {groups
        .filter(([, values]) => values.length > 0)
        .map(([label, values, className]) => (
          <div key={label}>
            <div className={MICRO_LABEL}>{t(label)}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {values.map((value) => (
                <Badge
                  key={value}
                  variant="outline"
                  className={`rounded-[4px] text-[11px] ${className}`}
                >
                  {value}
                </Badge>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function Activity({ termKey }: { termKey: string }) {
  const { t } = useTranslation();
  const [rows, setRows] = React.useState<TermActivity[] | null>(null);
  React.useEffect(() => {
    getTermActivity(termKey)
      .then((result) => setRows(result.activities))
      .catch(() => setRows([]));
  }, [termKey]);
  if (rows === null) {
    return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  }
  if (rows.length === 0) {
    return <p className="text-xs text-muted-foreground">{t("glossary.term.noActivity")}</p>;
  }
  return (
    <ol className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="flex items-baseline gap-3 text-sm">
          <span className="w-40 shrink-0 font-mono text-[11px] text-muted-foreground">
            {new Date(row.createdAt).toLocaleString()}
          </span>
          <span className="font-mono text-[11px] uppercase">{row.type}</span>
          <ActorChip actorRef={row.actor} />
        </li>
      ))}
    </ol>
  );
}

function LinkedDataProducts({ termId }: { termId: string }) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const { data: products, loading } = useDataProducts({ glossaryTermId: termId });
  if (loading || products.length === 0) return null;
  return (
    <section className="space-y-2" data-testid="term-data-products">
      <div className={MICRO_LABEL}>{t("dataProducts.storefront.title")}</div>
      <div className="flex flex-wrap gap-2">
        {products.map((product) => (
          <Link
            key={product.id}
            href={nsPath(`/data-products/${product.id}`)}
            className="inline-flex items-center gap-1.5 rounded-[4px] border-2 border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-muted"
            data-testid={`term-dp-${product.slug}`}
          >
            <Package className="size-3.5 text-muted-foreground" aria-hidden />
            <span>{product.name}</span>
            <code className="font-mono text-[10px] text-muted-foreground">
              products.{product.slug}
            </code>
          </Link>
        ))}
      </div>
    </section>
  );
}

/**
 * One term (SL1 R9, SL3 R7.3): what it is, where it sits in its scheme, what
 * binds data to it, and which documents are evidence of it.
 */
export default function GlossaryTermDetail() {
  const { t } = useTranslation();
  const router = useRouter();
  const nsPath = useNsPath();
  const termHref = useTermHref();
  const key = useStaticRouteParam("key");
  const [term, setTerm] = React.useState<TermDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [refresh, setRefresh] = React.useState(0);
  const [editing, setEditing] = React.useState(false);
  const [findInText, setFindInText] = React.useState(false);
  const [merging, setMerging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [usage, setUsage] = React.useState<TermUsage | null>(null);
  // The glossary list links straight to a term's evidence (?tab=evidence).
  const searchParams = useSearchParams();
  const [tab, setTab] = React.useState<TermTab>(() => {
    const wanted = searchParams?.get("tab");
    return termTabOf(wanted) ?? "overview";
  });
  const tabChosen = React.useRef(Boolean(searchParams?.get("tab")));

  useEntityDocumentTitle(term?.term ?? null);
  // "entity" only exists on an entity; anywhere else the page shows "overview".
  // The same for the properties of a business object.
  const shownTab =
    (tab === "entity" && term?.kind !== "ENTITY") ||
    (tab === "properties" && term?.modelKind !== "OBJECT")
      ? "overview"
      : tab;
  useDocumentView(
    term
      ? {
          title: t(
            `seo.glossaryTerm.tabs.${shownTab}.titleWithEntity` as TranslationKey,
            { name: term.term },
          ),
          description: t(
            `seo.glossaryTerm.tabs.${shownTab}.descriptionWithEntity` as TranslationKey,
            { name: term.term },
          ),
        }
      : null,
  );

  const termId = term?.id;
  React.useEffect(() => {
    if (!termId) return;
    let active = true;
    getTermUsage(termId)
      .then((result) => {
        if (active) setUsage(result);
      })
      .catch(() => {
        if (active) setUsage({ cases: [], watches: [] });
      });
    return () => {
      active = false;
    };
  }, [termId, refresh]);

  React.useEffect(() => {
    if (!key) return;
    let active = true;
    getTerm(key)
      .then((result) => {
        if (!active) return;
        setTerm(result);
        setError(null);
        // An entity is read by its mentions first; a concept by its definition.
        if (!tabChosen.current) {
          tabChosen.current = true;
          if (result.kind === "ENTITY") setTab("entity");
        }
        // An old key redirects to the current one.
        if (result.key !== key.toLowerCase()) {
          router.replace(`${termHref(result.key)}${window.location.search}`);
        }
      })
      .catch((loadError) => {
        if (active) setError(semanticErrorMessage(loadError, t("glossary.term.notFound")));
      });
    return () => {
      active = false;
    };
  }, [key, refresh, router, termHref, t]);

  async function transition(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setRefresh((value) => value + 1);
    } catch (actionError) {
      toast.error(semanticErrorMessage(actionError, t("glossary.actionFailed")));
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <DetailBackButton fallbackHref="/glossary" />
        <EmptyState icon={BookOpen} title={t("glossary.term.notFound")} description={error} />
      </div>
    );
  }
  if (!term) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DetailBackButton fallbackHref="/glossary" />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          {term.broaderChain[0]?.length ? (
            <nav aria-label={t("glossary.term.broaderPath")} className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              {term.broaderChain[0].map((entry) => (
                <React.Fragment key={entry.id}>
                  <TermLink termKey={entry.key} className="font-normal">
                    {entry.term}
                  </TermLink>
                  <ChevronRight className="h-3 w-3" />
                </React.Fragment>
              ))}
            </nav>
          ) : null}
          <PageHeading record>{term.term}</PageHeading>
          <ChangedBy entityType="glossary" entityId={term.id} />
          <div className="flex flex-wrap items-center gap-2">
            <TermKindBadge kind={term.kind} />
            <ModelKindBadge kind={term.modelKind} />
            <TermStatusBadge status={term.status} />
            {term.kind === "ENTITY" && (
              <Badge variant="outline" className="rounded-[4px] text-[10px]">
                {t(`glossary.entityTypes.${term.entityType}` as TranslationKey)}
              </Badge>
            )}
            <SchemeChip scheme={term.scheme} />
            <span className="font-mono text-[11px] text-muted-foreground">{term.key}</span>
            {term.packKey && (
              <span className="text-[11px] text-muted-foreground">
                {t("glossary.schemes.fromPack", { pack: term.packKey })}
              </span>
            )}
          </div>
          {term.replacedBy && (
            <p className="text-sm">
              {term.mergedAt ? t("entities.mergedInto") : t("glossary.term.replacedBy")}{" "}
              <TermLink termKey={term.replacedBy.key}>{term.replacedBy.term}</TermLink>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="rounded-[4px] border-2 border-border">
            <Link href={nsPath(mapHref({ term: term.key }))} data-testid="term-assets-on-map">
              <Waypoints className="h-4 w-4" />
              {t("assets.discover.overlay.showOnMap")}
            </Link>
          </Button>
          {term.status === "DRAFT" && (
            <Button
              disabled={busy}
              onClick={() => transition(() => approveTerm(term.id), t("glossary.approved"))}
            >
              <Check className="h-4 w-4" />
              {t("glossary.approve")}
            </Button>
          )}
          {term.status === "APPROVED" && (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => transition(() => unapproveTerm(term.id), t("glossary.term.unapproved"))}
                className="rounded-[4px] border-2 border-border"
              >
                <Undo2 className="h-4 w-4" />
                {t("glossary.term.unapprove")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => transition(() => deprecateTerm(term.id), t("glossary.term.deprecated"))}
                className="rounded-[4px] border-2 border-border"
              >
                <Archive className="h-4 w-4" />
                {t("glossary.term.deprecate")}
              </Button>
            </>
          )}
          {term.status === "DEPRECATED" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => transition(() => reinstateTerm(term.id), t("glossary.term.reinstated"))}
              className="rounded-[4px] border-2 border-border"
            >
              <RotateCcw className="h-4 w-4" />
              {t("glossary.term.reinstate")}
            </Button>
          )}
          {term.kind === "CONCEPT" && term.status === "APPROVED" && (
            <Button
              variant="outline"
              onClick={() =>
                router.push(
                  nsPath(
                    `/glossary?tab=map&concept=${encodeURIComponent(term.key)}${
                      term.modelKind === "OBJECT" ? "&layout=model" : ""
                    }`,
                  ),
                )
              }
              className="rounded-[4px] border-2 border-border"
            >
              <MapIcon className="h-4 w-4" />
              {t("glossary.term.showOnMap")}
            </Button>
          )}
          {term.kind === "CONCEPT" && (
            <Button
              variant="outline"
              onClick={() => setFindInText(true)}
              className="rounded-[4px] border-2 border-border"
            >
              <FileSearch className="h-4 w-4" />
              {t("glossary.findInText.open")}
            </Button>
          )}
          {term.kind === "ENTITY" && term.status !== "DEPRECATED" && (
            <Button
              variant="outline"
              onClick={() => setMerging(true)}
              className="rounded-[4px] border-2 border-border"
            >
              <GitMerge className="h-4 w-4" />
              {t("entities.merge.open")}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => setEditing(true)}
            className="rounded-[4px] border-2 border-border"
          >
            <Pencil className="h-4 w-4" />
            {t("glossary.edit")}
          </Button>
        </div>
      </div>

      <TermUsageStrip term={term} usage={usage} onOpen={setTab} />

      <Tabs
        urlParam="tab"
        value={shownTab}
        onValueChange={(value) => setTab(value as TermTab)}
      >
        <TabsList>
          <TabsTrigger value="overview">{t("glossary.term.tabs.overview")}</TabsTrigger>
          {term.kind === "ENTITY" && (
            <TabsTrigger value="entity">{t("glossary.term.tabs.entity")}</TabsTrigger>
          )}
          {term.modelKind === "OBJECT" && (
            <TabsTrigger value="properties">
              {t("glossary.term.tabs.properties")}
            </TabsTrigger>
          )}
          <TabsTrigger value="evidence">{t("glossary.term.tabs.evidence")}</TabsTrigger>
          <TabsTrigger value="bindings">{t("glossary.term.tabs.bindings")}</TabsTrigger>
          <TabsTrigger value="usage">{t("glossary.term.tabs.usage")}</TabsTrigger>
          <TabsTrigger value="activity">{t("glossary.term.tabs.activity")}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6 pt-4">
          <section className="space-y-2">
            <div className={MICRO_LABEL}>{t("glossary.editor.definitionLabel")}</div>
            <p className="max-w-3xl text-sm">
              {term.definition ?? (
                <span className="text-muted-foreground">{t("glossary.term.noDefinition")}</span>
              )}
            </p>
            {term.notes && <p className="max-w-3xl text-xs text-muted-foreground">{term.notes}</p>}
            {term.steward && (
              <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                {t("glossary.term.stewardLabel")}
                <ActorChip actorRef={term.steward} />
              </p>
            )}
          </section>
          <Labels term={term} />
          {term.modelKind === "VALUE" && (
            <UsedByProperties term={term} refreshKey={refresh} />
          )}
          <LinkedDataProducts termId={term.id} />
          {/* Where it is connected: the assets that carry it, what ties them
              together, and a way to dive into any of them. */}
          <section className="space-y-2">
            <div className={MICRO_LABEL}>{t("glossary.term.connections")}</div>
            <ExploreWorkspace mode="term" termId={term.id} rootLabel={term.term} />
          </section>
          {term.narrower.length > 0 && (
            <section className="space-y-2">
              <div className={MICRO_LABEL}>{t("glossary.term.narrower")}</div>
              <div className="flex flex-wrap gap-2">
                {term.narrower.map((entry) => (
                  <TermLink
                    key={entry.id}
                    termKey={entry.key}
                    className="rounded-[4px] border border-border px-2 py-0.5 text-xs font-normal"
                  >
                    {entry.term}
                  </TermLink>
                ))}
              </div>
            </section>
          )}
          <section className="space-y-2">
            <div className={MICRO_LABEL}>{t("glossary.term.relations")}</div>
            <TermRelations term={term} onChanged={() => setRefresh((value) => value + 1)} />
          </section>
          {term.generatedDetectors.length > 0 && (
            <section className="space-y-1">
              <div className={MICRO_LABEL}>{t("glossary.term.generatedDetectors")}</div>
              <p className="text-xs">
                {term.generatedDetectors.map((detector) => detector.name).join(", ")}
              </p>
            </section>
          )}
        </TabsContent>

        {term.kind === "ENTITY" && (
          <TabsContent value="entity" className="pt-4">
            <EntityPanel
              term={term}
              refreshKey={refresh}
              onChanged={() => setRefresh((value) => value + 1)}
            />
          </TabsContent>
        )}
        {term.modelKind === "OBJECT" && (
          <TabsContent value="properties" className="pt-4">
            <TermProperties
              term={term}
              refreshKey={refresh}
              onChanged={() => setRefresh((value) => value + 1)}
            />
          </TabsContent>
        )}
        <TabsContent value="evidence" className="pt-4">
          <TermEvidence term={term} />
        </TabsContent>
        <TabsContent value="bindings" className="pt-4">
          <TermBindings term={term} />
        </TabsContent>
        <TabsContent value="usage" className="pt-4">
          <TermCasesAndWatches term={term} usage={usage} />
        </TabsContent>
        <TabsContent value="activity" className="pt-4">
          <Activity termKey={term.key} />
        </TabsContent>
      </Tabs>

      <TermEditorDialog
        open={editing}
        onOpenChange={setEditing}
        term={term}
        onSaved={(saved) => {
          toast.success(t("glossary.saved"));
          if (saved.key !== term.key) router.replace(termHref(saved.key));
          else setRefresh((value) => value + 1);
        }}
      />
      <FindInTextDialog term={term} open={findInText} onOpenChange={setFindInText} />
      {term.kind === "ENTITY" && (
        <MergeEntityDialog
          term={term}
          open={merging}
          onOpenChange={setMerging}
          onMerged={(intoKey) => router.push(`${termHref(intoKey)}?tab=entity`)}
        />
      )}
    </div>
  );
}
