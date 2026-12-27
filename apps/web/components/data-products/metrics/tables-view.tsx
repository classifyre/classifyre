"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@workspace/ui/components";
import { EmbeddedAssistantLauncher } from "@/components/embedded-assistant/embedded-assistant";
import { panelHeadingClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage } from "@/lib/data-products";
import {
  connect,
  dropLink,
  newLink,
  putLink,
  setKey,
} from "@/lib/metric-links";
import {
  EMPTY_TABLE,
  fetchMetricSuggestions,
  putTable,
  semanticsOf,
  type SemanticLink,
  type SemanticPortDto,
  type Semantics,
  type SemanticsDraftDto,
  type SemanticsSuggestionsDto,
} from "@/lib/product-metrics";
import { useModel } from "@/components/glossary/model/model-words";
import type { GlossaryModelDto } from "@/lib/glossary-model";
import { HoldsField } from "./holds-field";
import { KeyField } from "./key-field";
import { draftProblems } from "./metric-check";
import { useNumberLanguage, useProblemText } from "./metric-words";
import { useMetricsForm, type MetricsAssistant } from "./use-metrics-assistant";
import type { MetricsDraftApi } from "./use-product-metrics";

const TablesCanvas = dynamic(
  () => import("./tables-canvas").then((module) => module.TablesCanvas),
  { ssr: false, loading: () => <Skeleton className="h-full w-full" /> },
);

const NONE = "none";
const controlClass = "h-9 w-full border-2 border-border rounded-[4px]";
type Suggested = SemanticsSuggestionsDto["links"][number];

function ColumnSelect({
  label,
  value,
  columns,
  onChange,
  none,
}: {
  label: string;
  value: string;
  columns: readonly { name: string }[];
  onChange: (column: string) => void;
  /** What having none is called; without it a column has to be chosen. */
  none?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select
        value={value || (none ? NONE : "")}
        onValueChange={(next) => onChange(next === NONE ? "" : next)}
      >
        <SelectTrigger className={controlClass} aria-label={label}>
          <SelectValue
            placeholder={t("dataProducts.metrics.editor.chooseColumn")}
          />
        </SelectTrigger>
        <SelectContent>
          {none && <SelectItem value={NONE}>{none}</SelectItem>}
          {columns.map((column) => (
            <SelectItem key={column.name} value={column.name}>
              {column.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** One table: its key, checked or not, the date of its rows, and what they are. */
function TableForm({
  table,
  semantics,
  draft,
  dirty,
  suggestedKey,
  suggestedHolds,
  model,
  onChange,
}: {
  table: SemanticPortDto;
  semantics: Semantics;
  draft: SemanticsDraftDto;
  dirty: boolean;
  suggestedKey: readonly string[] | null;
  suggestedHolds: SemanticsSuggestionsDto["holds"][number] | null;
  model: GlossaryModelDto | null;
  onChange: (next: Semantics) => void;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const { key, timeColumn } = semantics.tables[table.id] ?? EMPTY_TABLE;
  const check = draft.check?.current && !dirty ? draft.check : null;
  const checked = check?.tables.find((one) => one.id === table.id);
  const bad = check?.problems.some((one) => one.portId === table.id);
  return (
    <section
      className="space-y-3"
      data-testid={`metric-table-form-${table.name}`}
    >
      <h3 className="text-sm font-semibold">{table.label}</h3>
      <div className="space-y-1.5">
        <Label>{t("dataProducts.metrics.tablesView.key")}</Label>
        <KeyField
          table={table}
          value={key}
          onChange={(next) => onChange(setKey(semantics, table.id, next))}
        />
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {checked && !bad ? (
            <>
              <Check className="size-3.5" aria-hidden />
              {t("dataProducts.metrics.tablesView.keyChecked", {
                rows: new Intl.NumberFormat(language).format(checked.rows),
              })}
            </>
          ) : key.length ? (
            !bad && t("dataProducts.metrics.tablesView.keyUnchecked")
          ) : (
            t("dataProducts.metrics.tablesView.keyNone")
          )}
        </p>
        {!key.length && suggestedKey && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              onChange(setKey(semantics, table.id, [...suggestedKey]))
            }
          >
            {t("dataProducts.metrics.tablesView.useKey", {
              columns: suggestedKey.join(", "),
            })}
          </Button>
        )}
      </div>
      <ColumnSelect
        label={t("dataProducts.metrics.tablesView.time")}
        value={timeColumn ?? ""}
        columns={table.columns.filter((column) =>
          /date|time/i.test(column.type),
        )}
        none={t("dataProducts.metrics.tablesView.timeNone")}
        onChange={(column) =>
          onChange(
            putTable(semantics, table.id, { timeColumn: column || null }),
          )
        }
      />
      <HoldsField
        table={table}
        semantics={semantics}
        model={model}
        suggested={suggestedHolds}
        onChange={onChange}
      />
    </section>
  );
}

/** One link: which tables, and which column stands for each key column. */
function LinkForm({
  link,
  tables,
  semantics,
  draft,
  dirty,
  onChange,
}: {
  link: SemanticLink;
  tables: readonly SemanticPortDto[];
  semantics: Semantics;
  draft: SemanticsDraftDto;
  dirty: boolean;
  onChange: (next: Semantics) => void;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const number = new Intl.NumberFormat(language);
  const from = tables.find((table) => table.id === link.from);
  const to = tables.find((table) => table.id === link.to);
  const checked =
    draft.check?.current && !dirty
      ? draft.check.links.find((one) => one.id === link.id)
      : undefined;
  const ends = (patch: { from?: string; to?: string }) => {
    const next = { ...link, ...patch };
    onChange(
      putLink(semantics, {
        ...newLink(semantics, next.from, next.to),
        id: link.id,
        name: link.name,
      }),
    );
  };
  return (
    <section
      className="space-y-3 rounded-[4px] border-2 border-border p-3"
      data-testid="metric-link-form"
    >
      <div className="grid grid-cols-2 gap-2">
        {(["from", "to"] as const).map((side) => (
          <div key={side} className="space-y-1.5">
            <Label>{t(`dataProducts.metrics.tablesView.${side}`)}</Label>
            <Select
              value={link[side]}
              onValueChange={(id) => ends({ [side]: id })}
            >
              <SelectTrigger
                className={controlClass}
                aria-label={t(`dataProducts.metrics.tablesView.${side}`)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tables.map((table) => (
                  <SelectItem
                    key={table.id}
                    value={table.id}
                    disabled={
                      table.id === link[side === "from" ? "to" : "from"]
                    }
                  >
                    {table.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      {from &&
        to &&
        (link.toColumns.length === 0 ? (
          <div className="space-y-1.5">
            <Label>
              {t("dataProducts.metrics.tablesView.toColumn", {
                table: to.label,
              })}
            </Label>
            <KeyField
              table={to}
              value={[]}
              onChange={(key) => onChange(setKey(semantics, to.id, key))}
            />
          </div>
        ) : (
          link.toColumns.map((column, index) => (
            <ColumnSelect
              key={column}
              label={`${t("dataProducts.metrics.tablesView.fromColumn", {
                table: from.label,
              })} = ${to.label}.${column}`}
              value={link.fromColumns[index] ?? ""}
              columns={from.columns}
              onChange={(picked) =>
                onChange(
                  putLink(semantics, {
                    ...link,
                    fromColumns: link.toColumns.map((_, at) =>
                      at === index ? picked : (link.fromColumns[at] ?? ""),
                    ),
                  }),
                )
              }
            />
          ))
        ))}
      <label className="flex items-start gap-2 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={link.cardinality === "one_to_one"}
          onCheckedChange={(on) =>
            onChange(
              putLink(semantics, {
                ...link,
                cardinality: on === true ? "one_to_one" : "many_to_one",
              }),
            )
          }
        />
        {t("dataProducts.metrics.tablesView.oneToOne")}
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {checked &&
            t("dataProducts.metrics.tablesView.matched", {
              matched: number.format(checked.matched),
              rows: number.format(checked.rows),
            })}
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange(dropLink(semantics, link.id))}
        >
          <Trash2 className="mr-1.5 size-4" aria-hidden />
          {t("dataProducts.metrics.tablesView.removeLink")}
        </Button>
      </div>
    </section>
  );
}

const linkKey = (link: Suggested) =>
  JSON.stringify([link.from, link.fromColumns, link.to, link.toColumns]);

/**
 * Keys and links of the published tables: what makes sure that every row is
 * counted once. A drawing beside forms; on a phone the forms alone, which can
 * do everything the drawing can.
 */
export function TablesView({
  productId,
  api,
  draft,
  chat,
  onBack,
  onSaved,
}: {
  productId: string;
  api: MetricsDraftApi;
  draft: SemanticsDraftDto;
  chat: MetricsAssistant;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const problemText = useProblemText(draft);
  const model = useModel(true);
  const [edited, setEdited] = useState<Semantics | null>(null);
  const [selected, setSelected] = useState<{
    kind: "table" | "link";
    id: string;
  } | null>(null);
  const [suggestions, setSuggestions] =
    useState<SemanticsSuggestionsDto | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [busy, setBusy] = useState<"save" | "check" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchMetricSuggestions(productId)
      .then((found) => alive && setSuggestions(found))
      // Suggestions help; everything can be set without them.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [productId]);

  const semantics = edited ?? semanticsOf(draft);
  const dirty = edited !== null;
  // The next save here writes everything: what is not saved goes first.
  useMetricsForm(chat, {
    semantics,
    flush: async () => {
      if (!edited) return;
      await api.save(edited);
      setEdited(null);
    },
  });
  const { tables } = draft;
  const label = (id: string) =>
    tables.find((table) => table.id === id)?.label ?? id;
  const suggested = (suggestions?.links ?? []).filter(
    (link) =>
      !dismissed.includes(linkKey(link)) &&
      !semantics.links.some(
        (one) =>
          [one.from, one.to].sort().join() ===
          [link.from, link.to].sort().join(),
      ),
  );
  const use = (link: Suggested) => {
    const next = semantics.tables[link.to]?.key.length
      ? semantics
      : setKey(semantics, link.to, link.toColumns);
    const fresh: SemanticLink = {
      ...newLink(next, link.from, link.to),
    };
    fresh.fromColumns = fresh.toColumns.map(
      (column) => link.fromColumns[link.toColumns.indexOf(column)] ?? "",
    );
    setEdited(putLink(next, fresh));
    setSelected({ kind: "link", id: fresh.id });
  };
  const problems = dirty
    ? []
    : draftProblems(draft).filter((problem) => !problem.metricId);
  const running = draft.check?.status === "running";
  const allGood =
    !dirty &&
    draft.check?.current &&
    draft.check.status === "passed" &&
    problems.length === 0;

  const save = async (then: "save" | "check") => {
    setBusy(then);
    setError(null);
    try {
      if (edited) {
        await api.save(edited);
        setEdited(null);
        onSaved();
        if (then === "save") {
          toast.success(t("dataProducts.metrics.editor.savedToast"));
        }
      }
      if (then === "check") await api.check();
    } catch (cause) {
      setError(await apiErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const addLink = () => {
    const [first, second] = tables;
    if (!first || !second) return;
    const link = newLink(semantics, first.id, second.id);
    setEdited(putLink(semantics, link));
    setSelected({ kind: "link", id: link.id });
  };

  // Beside the drawing only what was clicked; on a phone everything.
  const shownOn = (kind: "table" | "link", id: string) =>
    selected?.kind === kind && selected.id === id ? "" : "md:hidden";

  return (
    <div className="space-y-3" data-testid="metric-tables-view">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={onBack}
          data-testid="metric-tables-back"
        >
          <ArrowLeft className="mr-1.5 size-4" aria-hidden />
          {t("dataProducts.metrics.tablesView.back")}
        </Button>
        <h2 className={panelHeadingClass}>
          {t("dataProducts.metrics.tablesView.title")}
        </h2>
        <div className="ml-auto flex items-center gap-2">
          {dirty && (
            <span className="text-xs text-muted-foreground">
              {t("dataProducts.metrics.tablesView.unsaved")}
            </span>
          )}
          <EmbeddedAssistantLauncher
            session={chat.session}
            className="h-8 rounded-[4px]"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null || running}
            onClick={() => void save("check")}
            data-testid="metric-tables-check"
          >
            {(busy === "check" || running) && (
              <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
            )}
            {running
              ? t("dataProducts.metrics.editor.checking")
              : t("dataProducts.metrics.tablesView.check")}
          </Button>
          <Button
            size="sm"
            disabled={!dirty || busy !== null}
            onClick={() => void save("save")}
            data-testid="metric-tables-save"
          >
            {t("dataProducts.metrics.tablesView.save")}
          </Button>
        </div>
      </div>
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        {t("dataProducts.metrics.tablesView.intro")}
      </p>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-hidden rounded-[4px] border-2 border-border md:grid md:h-[calc(100dvh-16rem)] md:min-h-[480px] md:grid-cols-[1fr_21rem]">
        <div className="hidden min-h-0 border-r-2 border-border bg-background md:block">
          <TablesCanvas
            tables={tables}
            semantics={semantics}
            suggested={suggested}
            selectedTable={selected?.kind === "table" ? selected.id : null}
            selectedLink={selected?.kind === "link" ? selected.id : null}
            onSelectTable={(id) => setSelected({ kind: "table", id })}
            onSelectLink={(id) => setSelected({ kind: "link", id })}
            onConnect={(from, to) => {
              const made = connect(semantics, from, to);
              if (!made) return;
              setEdited(made.semantics);
              setSelected({ kind: "link", id: made.link.id });
            }}
            onUse={use}
            onDismiss={(link) => setDismissed((now) => [...now, linkKey(link)])}
          />
        </div>

        <div className="min-h-0 space-y-6 overflow-y-auto p-4">
          {allGood && (
            <p
              className="flex items-center gap-2 text-sm"
              data-testid="metric-tables-good"
            >
              <Check className="size-4" aria-hidden />
              {t("dataProducts.metrics.tablesView.allGood")}
            </p>
          )}
          {problems.length > 0 && (
            <ul className="space-y-1.5" data-testid="metric-tables-problems">
              {problems.map((problem, index) => (
                <li key={index} className="flex items-start gap-2 text-sm">
                  <X
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                    aria-hidden
                  />
                  {problemText(problem)}
                </li>
              ))}
            </ul>
          )}
          {selected?.kind !== "table" && (
            <p className="hidden text-sm text-muted-foreground md:block">
              {t("dataProducts.metrics.tablesView.select")}
            </p>
          )}

          {tables.map((table) => (
            <div key={table.id} className={shownOn("table", table.id)}>
              <TableForm
                table={table}
                semantics={semantics}
                draft={draft}
                dirty={dirty}
                suggestedKey={
                  suggestions?.keys.find((one) => one.table === table.id)
                    ?.columns ?? null
                }
                suggestedHolds={
                  suggestions?.holds.find((one) => one.table === table.id) ??
                  null
                }
                model={model}
                onChange={setEdited}
              />
            </div>
          ))}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {t("dataProducts.metrics.tablesView.links")}
              </h3>
              {tables.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={addLink}
                  data-testid="metric-add-link"
                >
                  <Plus className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.metrics.tablesView.addLink")}
                </Button>
              )}
            </div>
            {semantics.links.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t("dataProducts.metrics.tablesView.linksNone")}
              </p>
            )}
            {semantics.links.map((link) => (
              <div key={link.id} className="space-y-2">
                <button
                  type="button"
                  className="hidden w-full cursor-pointer items-center gap-2 text-left text-sm underline-offset-4 hover:underline md:flex"
                  aria-expanded={selected?.id === link.id}
                  onClick={() =>
                    setSelected(
                      selected?.id === link.id
                        ? null
                        : { kind: "link", id: link.id },
                    )
                  }
                >
                  <Link2 className="size-4 shrink-0" aria-hidden />
                  {label(link.from)} → {label(link.to)}
                </button>
                <div className={shownOn("link", link.id)}>
                  <LinkForm
                    link={link}
                    tables={tables}
                    semantics={semantics}
                    draft={draft}
                    dirty={dirty}
                    onChange={setEdited}
                  />
                </div>
              </div>
            ))}
          </section>

          {suggested.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">
                {t("dataProducts.metrics.tablesView.suggested")}
              </h3>
              <ul className="space-y-2">
                {suggested.map((link) => (
                  <li
                    key={linkKey(link)}
                    className="flex items-center justify-between gap-2 rounded-[4px] border-2 border-dashed border-border p-2 text-sm"
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {t("dataProducts.metrics.tablesView.suggestedOne", {
                        from: label(link.from),
                        to: label(link.to),
                        columns: link.fromColumns
                          .map(
                            (column, at) => `${column} = ${link.toColumns[at]}`,
                          )
                          .join(", "),
                      })}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => use(link)}
                      data-testid="metric-use-link"
                    >
                      {t("dataProducts.metrics.tablesView.use")}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
