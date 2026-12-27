"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  BookOpen,
  Download,
  Loader2,
  Package,
  Plus,
  Upload,
} from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { useDocumentView } from "@/components/document-title-updater";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { MEANING_URL_KEYS, MeaningMap } from "@/components/glossary/meaning-map/meaning-map";
import { glossaryTabOf, type GlossaryTab } from "@/lib/glossary-tabs";
import {
  exportGlossaryUrl,
  installPack,
  listPacks,
  proposalCounts,
  semanticErrorMessage,
  type Term,
  type TermKind,
} from "@/lib/semantic-api";
import { EntityLabelsCard } from "./entity-sections";
import { GlossaryImportDialog } from "./glossary-import-dialog";
import { OssieExportDialog } from "./ossie-export-dialog";
import { ProposalsPanel } from "./proposals-panel";
import { SchemesPanel } from "./schemes-panel";
import { TermEditorDialog } from "./term-editor-dialog";
import { TermsPanel } from "./terms-panel";
import { VocabularyPanel } from "./vocabulary-panel";
import { PageHeading } from "@/components/page-title";

type Tab = GlossaryTab;

function PacksDialog({
  open,
  onOpenChange,
  onInstalled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInstalled: () => void;
}) {
  const { t } = useTranslation();
  const [packs, setPacks] = React.useState<Awaited<
    ReturnType<typeof listPacks>
  > | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [dryRun, setDryRun] = React.useState<{
    key: string;
    counts: Record<string, number>;
    bindings: Record<string, number>;
  } | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setDryRun(null);
    listPacks()
      .then(setPacks)
      .catch(() => setPacks({ installed: [], available: [] }));
  }, [open]);

  async function preview(key: string) {
    setBusy(key);
    try {
      const result = await installPack(key, true);
      setDryRun({
        key,
        counts: result.terms.counts,
        bindings: result.bindings.counts,
      });
    } catch (error) {
      toast.error(semanticErrorMessage(error, t("glossary.packs.failed")));
    } finally {
      setBusy(null);
    }
  }

  async function install(key: string) {
    setBusy(key);
    try {
      await installPack(key, false);
      toast.success(t("glossary.packs.installed"));
      onInstalled();
      onOpenChange(false);
    } catch (error) {
      toast.error(semanticErrorMessage(error, t("glossary.packs.failed")));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("glossary.packs.title")}</DialogTitle>
          <DialogDescription>
            {t("glossary.packs.description")}
          </DialogDescription>
        </DialogHeader>
        {packs === null ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          <ul className="space-y-2">
            {packs.available.map((pack) => (
              <li
                key={pack.key}
                className="space-y-2 rounded-[4px] border-2 border-border px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{pack.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        v{pack.version}
                      </span>
                      {pack.installedVersion && (
                        <Badge
                          variant="outline"
                          className="rounded-[4px] text-[10px]"
                        >
                          {t("glossary.packs.installedVersion", {
                            version: pack.installedVersion,
                          })}
                        </Badge>
                      )}
                    </div>
                    {pack.description && (
                      <p className="text-xs text-muted-foreground">
                        {pack.description}
                      </p>
                    )}
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {t("glossary.packs.counts", {
                        schemes: String(pack.counts.schemes ?? 0),
                        terms: String(pack.counts.terms ?? 0),
                        bindings: String(pack.counts.bindings ?? 0),
                      })}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => preview(pack.key)}
                      className="h-8 rounded-[4px] border-2 border-border text-xs"
                    >
                      {t("glossary.packs.preview")}
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => install(pack.key)}
                      className="h-8 rounded-[4px] text-xs"
                    >
                      {busy === pack.key && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {pack.installedVersion
                        ? t("glossary.packs.reinstall")
                        : t("glossary.packs.install")}
                    </Button>
                  </div>
                </div>
                {dryRun?.key === pack.key && (
                  <p className="rounded-[4px] bg-muted/50 px-3 py-2 text-xs">
                    {t("glossary.packs.dryRun", {
                      create: String(dryRun.counts.create ?? 0),
                      update: String(dryRun.counts.update ?? 0),
                      skip: String(dryRun.counts.skip ?? 0),
                      bindings: String(
                        Object.values(dryRun.bindings).reduce(
                          (a, b) => a + b,
                          0,
                        ),
                      ),
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The glossary (SL1–SL4): concepts and entities, schemes, the vocabulary the
 * data actually produces, and the review queue — one workspace.
 */
export function GlossaryWorkspace({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  // Other pages link straight to a tab: an entity's candidates to the review
  // queue (?tab=proposals), the Entities switch to its list (?tab=entities).
  const searchParams = useSearchParams();
  const [tab, setTab] = React.useState<Tab>(() => {
    const wanted = searchParams?.get("tab");
    return glossaryTabOf(wanted) ?? "map";
  });
  // Each tab has its own title and description; the embedded copy (inside
  // another page) leaves the host page's head alone.
  useDocumentView(
    embedded
      ? null
      : {
          title: t(`seo.glossary.tabs.${tab}.title` as TranslationKey),
          description: t(`seo.glossary.tabs.${tab}.description` as TranslationKey),
        },
  );
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [editing, setEditing] = React.useState<Term | null>(null);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [packsOpen, setPacksOpen] = React.useState(false);
  const [ossieOpen, setOssieOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [pending, setPending] = React.useState(0);

  const bump = React.useCallback(() => setRefreshKey((value) => value + 1), []);

  // The map keeps its view in the URL; it goes when the map tab does.
  const changeTab = React.useCallback((next: Tab) => {
    if (next !== "map" && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      for (const key of MEANING_URL_KEYS) url.searchParams.delete(key);
      window.history.replaceState(null, "", url.toString());
    }
    setTab(next);
  }, []);

  /** Open the map on one scheme (the map reads its view from the URL). */
  const showSchemeOnMap = React.useCallback((schemeId: string) => {
    const url = new URL(window.location.href);
    for (const key of MEANING_URL_KEYS) url.searchParams.delete(key);
    url.searchParams.set("schemes", schemeId);
    window.history.replaceState(null, "", url.toString());
    setTab("map");
  }, []);

  React.useEffect(() => {
    proposalCounts()
      .then((counts) =>
        setPending(
          Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0),
        ),
      )
      .catch(() => setPending(0));
  }, [refreshKey]);

  const defaultKind: TermKind = tab === "entities" ? "ENTITY" : "CONCEPT";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!embedded ? (
          <div className="flex items-center gap-3">
            <BookOpen className="size-7" />
            <PageHeading>
              {t("glossary.title")}
            </PageHeading>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("glossary.description")}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setPacksOpen(true)}
            className="rounded-[4px] border-2 border-border"
          >
            <Package className="h-4 w-4" />
            {t("glossary.packs.open")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="rounded-[4px] border-2 border-border"
              >
                <Download className="h-4 w-4" />
                {t("glossary.transfer")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <a href={exportGlossaryUrl("csv")} download>
                  {t("glossary.export.csv")}
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={exportGlossaryUrl("skos")} download>
                  {t("glossary.export.skos")}
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setOssieOpen(true)}>
                {t("glossary.export.ossie")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setImportOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                {t("glossary.import.title")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            {t("glossary.addTerm")}
          </Button>
        </div>
      </div>

      <Tabs
        urlParam={embedded ? undefined : "tab"}
        value={tab}
        onValueChange={(value) => changeTab(value as Tab)}
      >
        <TabsList>
          <TabsTrigger value="map">
            {t("glossary.tabs.map")}
          </TabsTrigger>
          <TabsTrigger value="concepts">
            {t("glossary.tabs.concepts")}
          </TabsTrigger>
          <TabsTrigger value="entities">
            {t("glossary.tabs.entities")}
          </TabsTrigger>
          <TabsTrigger value="schemes">
            {t("glossary.tabs.schemes")}
          </TabsTrigger>
          <TabsTrigger value="vocabulary">
            {t("glossary.tabs.vocabulary")}
          </TabsTrigger>
          <TabsTrigger value="proposals">
            {t("glossary.tabs.proposals")}
            {pending > 0 && (
              <span className="ml-1.5 rounded-full bg-accent px-1.5 font-mono text-[10px] text-accent-foreground">
                {pending}
              </span>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="concepts" className="pt-4">
          <TermsPanel
            kind="CONCEPT"
            refreshKey={refreshKey}
            onEdit={(term) => {
              setEditing(term);
              setEditorOpen(true);
            }}
            onChanged={bump}
          />
        </TabsContent>
        <TabsContent value="entities" className="space-y-4 pt-4">
          <EntityLabelsCard onSaved={bump} />
          <TermsPanel
            kind="ENTITY"
            refreshKey={refreshKey}
            onEdit={(term) => {
              setEditing(term);
              setEditorOpen(true);
            }}
            onChanged={bump}
          />
        </TabsContent>
        <TabsContent value="schemes" className="pt-4">
          <SchemesPanel refreshKey={refreshKey} onChanged={bump} onShowOnMap={showSchemeOnMap} />
        </TabsContent>
        <TabsContent value="map" className="pt-4">
          <MeaningMap
            editable
            refreshKey={refreshKey}
            onChanged={bump}
            className="h-[calc(100dvh-16rem)] min-h-[520px]"
          />
        </TabsContent>
        <TabsContent value="vocabulary" className="pt-4">
          <VocabularyPanel refreshKey={refreshKey} onChanged={bump} />
        </TabsContent>
        <TabsContent value="proposals" className="pt-4">
          <ProposalsPanel refreshKey={refreshKey} onChanged={bump} />
        </TabsContent>
      </Tabs>

      <TermEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        term={editing}
        defaultKind={defaultKind}
        onSaved={() => {
          toast.success(t("glossary.saved"));
          bump();
        }}
      />
      <PacksDialog
        open={packsOpen}
        onOpenChange={setPacksOpen}
        onInstalled={bump}
      />
      <OssieExportDialog open={ossieOpen} onOpenChange={setOssieOpen} />
      <GlossaryImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={bump}
      />
    </div>
  );
}
