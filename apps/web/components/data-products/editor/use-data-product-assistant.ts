"use client";

import * as React from "react";
import type { AssistantUiAction } from "@workspace/schemas/assistant";
import {
  resultRows,
  type DescribedColumn,
  type ResultSource,
} from "@/components/visual-schema/lib/result-spec";
import type { EmbeddedSurface } from "@/components/embedded-assistant/surface";
import { applySetResult } from "@/lib/assistant-set-result";
import type {
  DataProductGlossaryTermDto,
  DataProductOptionsDto,
  OutputPortPreviewDto,
} from "@/lib/data-products";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { lookupTerms } from "@/lib/semantic-api";
import type { PortDesign, PortDesignSnapshot } from "./use-port-design";

export interface DataProductAssistantSnapshot {
  /** The product, once it is saved; null while it is a draft. */
  entityId: string | null;
  /** A draft's own key, so its chat moves along when it is saved. */
  draftKey?: string;
  canEdit: boolean;
  values: {
    name: string;
    slug?: string;
    portName?: string;
    description: string;
    domains: DataProductGlossaryTermDto[];
    glossaryTerms: DataProductGlossaryTermDto[];
    sql: string;
    intendedAudience?: string;
    freshnessTarget?: string;
    supportChannel?: string;
    instructions?: string;
    constraints?: string;
    tags?: string;
    owningGroupId?: string;
  };
  missingFields: string[];
  errors: string[];
  preview: OutputPortPreviewDto | null;
  options: DataProductOptionsDto | null | undefined;
  design: PortDesign;
  /** What the port's SQL returns, from the last preview. */
  described?: readonly DescribedColumn[] | null;
  onPatchField: (path: string, value: unknown) => Promise<void> | void;
  /** Saves the page; says how it went. */
  onSaveDataProduct: (input: {
    intent: "draft" | "publish";
  }) => Promise<string>;
}

/** What an approved change touched, as it was, so the chat can put it back. */
interface DataProductChangeSnapshot {
  canvas: PortDesignSnapshot | null;
  fields: { path: string; value: unknown }[];
}

/** The page's current value of a field the assistant may patch. */
function currentFieldValue(
  values: DataProductAssistantSnapshot["values"],
  path: string,
): { known: boolean; value: unknown } {
  switch (path) {
    case "name":
    case "description":
    case "intendedAudience":
    case "freshnessTarget":
    case "supportChannel":
    case "instructions":
    case "constraints":
    case "tags":
      return { known: true, value: values[path] ?? "" };
    case "domains":
      return { known: true, value: values.domains };
    case "glossaryTerms":
      return { known: true, value: values.glossaryTerms };
    default:
      return { known: false, value: undefined };
  }
}

/** Resolve domain names, keys or ids against the loaded domain options. */
export function resolveDomains(
  raw: unknown,
  available: readonly DataProductGlossaryTermDto[],
): DataProductGlossaryTermDto[] | null {
  if (!Array.isArray(raw)) return null;
  const resolved: DataProductGlossaryTermDto[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const needle =
      typeof item === "string"
        ? item.trim().toLowerCase()
        : item && typeof item === "object" && "id" in item
          ? String((item as { id: unknown }).id)
              .trim()
              .toLowerCase()
          : item && typeof item === "object" && "term" in item
            ? String((item as { term: unknown }).term)
                .trim()
                .toLowerCase()
            : "";
    if (!needle) continue;
    const match = available.find(
      (d) =>
        d.id.toLowerCase() === needle ||
        d.key.toLowerCase() === needle ||
        d.term.toLowerCase() === needle,
    );
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      resolved.push(match);
    }
  }
  return resolved;
}

/** Resolve glossary term names, keys or ids via live glossary lookup. */
export async function resolveGlossaryTerms(
  raw: unknown,
  existing: readonly DataProductGlossaryTermDto[],
): Promise<DataProductGlossaryTermDto[] | null> {
  if (!Array.isArray(raw)) return null;
  const resolved: DataProductGlossaryTermDto[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      "id" in item &&
      "key" in item &&
      "term" in item
    ) {
      const candidate = item as DataProductGlossaryTermDto;
      if (!seen.has(candidate.id)) {
        seen.add(candidate.id);
        resolved.push({
          id: candidate.id,
          key: candidate.key,
          term: candidate.term,
        });
      }
      continue;
    }
    const text = typeof item === "string" ? item.trim() : "";
    if (!text) continue;
    const lower = text.toLowerCase();
    const fromExisting = existing.find(
      (t) =>
        t.id.toLowerCase() === lower ||
        t.key.toLowerCase() === lower ||
        t.term.toLowerCase() === lower,
    );
    if (fromExisting && !seen.has(fromExisting.id)) {
      seen.add(fromExisting.id);
      resolved.push(fromExisting);
      continue;
    }
    try {
      const hits = await lookupTerms(text, { limit: 6 });
      const exact =
        hits.find(
          (h) =>
            h.status !== "DEPRECATED" &&
            (h.key.toLowerCase() === lower || h.term.toLowerCase() === lower),
        ) ?? hits.find((h) => h.status !== "DEPRECATED");
      if (exact && !seen.has(exact.id)) {
        seen.add(exact.id);
        resolved.push({ id: exact.id, key: exact.key, term: exact.term });
      }
    } catch {
      // Ignore lookup failures for individual terms.
    }
  }
  return resolved;
}

/** The form's labels for the fields the assistant may change. */
const FIELD_LABELS: Record<string, TranslationKey> = {
  name: "dataProducts.fields.name",
  description: "dataProducts.fields.description",
  domains: "dataProducts.fields.domains",
  glossaryTerms: "dataProducts.fields.glossaryTerms",
  intendedAudience: "dataProducts.fields.intendedAudience",
  tags: "dataProducts.fields.tags",
  freshnessTarget: "dataProducts.sla.freshnessTarget",
  supportChannel: "dataProducts.sla.supportChannel",
  instructions: "dataProducts.context.instructions",
  constraints: "dataProducts.context.constraints",
  result: "dataProducts.result.proposalColumn",
  resultRemove: "dataProducts.result.proposalRemove",
};

/** What feeds a result row, as the assistant reads it: text, or "needs a source". */
function sourceText(
  source: ResultSource,
  tableName: (id: string) => string,
): string {
  switch (source.kind) {
    case "column":
      return `${tableName(source.tableId)}.${source.column}`;
    case "aggregate":
    case "formula":
      return source.text;
    case "sql":
      return "written in SQL";
    case "none":
      return "needs a source";
  }
}

/**
 * The Data Product page as the canvas chat sees it: what it is told about the
 * page, what it says first, and how its proposals land on the canvas and the
 * form.
 */
export function useDataProductAssistant(
  snapshot: DataProductAssistantSnapshot,
): EmbeddedSurface {
  const { t } = useTranslation();
  const ref = React.useRef(snapshot);
  ref.current = snapshot;

  const { spec, mapping } = snapshot.design;
  const writtenInSql = Boolean(mapping && !mapping.ok);
  const rows = resultRows(spec, null, snapshot.described, writtenInSql);
  const sql = snapshot.values.sql.trim();
  const tables = spec.tables.length;
  const unsourced = rows.filter((row) => row.source.kind === "none").length;
  const undescribed = rows.filter((row) => !row.description?.trim()).length;
  const problems = snapshot.preview?.problems.length ?? 0;
  const draft = snapshot.entityId === null;
  const unnamed = !snapshot.values.name.trim();

  const greeting = React.useMemo(() => {
    const lines: string[] = [];
    if (tables === 0 && !sql) {
      lines.push(
        t(
          draft
            ? "embeddedAssistant.dataProduct.emptyDraft"
            : "embeddedAssistant.dataProduct.emptyPort",
        ),
      );
    } else {
      lines.push(
        t("embeddedAssistant.dataProduct.reads", {
          tables:
            tables === 1
              ? t("embeddedAssistant.dataProduct.tableOne")
              : t("embeddedAssistant.dataProduct.tableMany", { count: tables }),
          columns:
            rows.length === 1
              ? t("embeddedAssistant.dataProduct.columnOne")
              : t("embeddedAssistant.dataProduct.columnMany", {
                  count: rows.length,
                }),
        }),
      );
      if (unsourced > 0) {
        lines.push(
          unsourced === 1
            ? t("embeddedAssistant.dataProduct.unsourcedOne")
            : t("embeddedAssistant.dataProduct.unsourced", { count: unsourced }),
        );
      }
      if (problems > 0) {
        lines.push(
          problems === 1
            ? t("embeddedAssistant.dataProduct.problemsOne")
            : t("embeddedAssistant.dataProduct.problems", { count: problems }),
        );
      }
    }
    const suggestions: EmbeddedSurface["greeting"]["suggestions"] = [];
    const ask = (id: string, key: TranslationKey, params?: Record<string, number>) =>
      suggestions.push({ id, kind: "question", label: t(key, params) });
    const change = (id: string, key: TranslationKey, params?: Record<string, number>) =>
      suggestions.push({ id, kind: "change", label: t(key, params) });
    if (problems > 0) ask("why-failing", "embeddedAssistant.dataProduct.ask.whyFailing");
    if (unsourced === 1) {
      change("fill", "embeddedAssistant.dataProduct.ask.fillOne");
    } else if (unsourced > 1) {
      change("fill", "embeddedAssistant.dataProduct.ask.fill", { count: unsourced });
    }
    if (tables === 0 && !sql) {
      ask("find-tables", "embeddedAssistant.dataProduct.ask.findTables");
      suggestions.push({
        id: "columns",
        kind: "change",
        label: t("embeddedAssistant.dataProduct.ask.columns"),
        prefill: t("embeddedAssistant.dataProduct.ask.columnsPrefill"),
      });
    } else if (sql) {
      ask("explain", "embeddedAssistant.dataProduct.ask.explain");
      if (undescribed === 1) {
        change("describe-columns", "embeddedAssistant.dataProduct.ask.describeColumnsOne");
      } else if (undescribed > 1) {
        change("describe-columns", "embeddedAssistant.dataProduct.ask.describeColumns", {
          count: undescribed,
        });
      }
      change("filter", "embeddedAssistant.dataProduct.ask.filter");
    } else {
      ask("combine", "embeddedAssistant.dataProduct.ask.combine");
    }
    if (unnamed) change("describe", "embeddedAssistant.dataProduct.ask.describe");
    return { text: lines.join(" "), suggestions: suggestions.slice(0, 4) };
  }, [t, tables, sql, rows.length, unsourced, undescribed, problems, draft, unnamed]);

  // What the chat notices as "you changed the canvas": the query and what it returns.
  const fingerprint = JSON.stringify([
    snapshot.values.sql,
    rows.map((row) => [row.name, row.source.kind]),
  ]);

  const surface = React.useMemo(
    () => ({
      surface: "data-product" as const,
      fieldLabel: (path: string) =>
        FIELD_LABELS[path] ? t(FIELD_LABELS[path]) : null,
      getContext: () => {
        const current = ref.current;
        // The result table: what the person expects the query to return.
        const { spec, mapping } = current.design;
        const writtenInSql = Boolean(mapping && !mapping.ok);
        const tableName = (id: string) =>
          spec.tables.find((tbl) => tbl.id === id)?.sqlName ?? id;
        const rows = resultRows(spec, null, current.described, writtenInSql);
        const result = rows.map((row) => ({
          name: row.name,
          declared: row.declared,
          ...(row.description ? { description: row.description } : {}),
          ...(row.type ? { type: row.type } : {}),
          ...(row.examples?.length ? { examples: row.examples } : {}),
          ...(row.term ? { term: row.term.term } : {}),
          source: sourceText(row.source, tableName),
        }));
        const tablesOnCanvas = spec.tables.map((tbl) => ({
          sqlName: tbl.sqlName,
          alias: tbl.alias,
          keep: tbl.keep,
          filters: tbl.filters,
        }));
        const { values } = current;
        const optional = (
          [
            "slug",
            "portName",
            "intendedAudience",
            "freshnessTarget",
            "supportChannel",
            "instructions",
            "constraints",
            "tags",
            "owningGroupId",
          ] as const
        ).flatMap((key) =>
          values[key] !== undefined ? [[key, values[key]] as const] : [],
        );
        return {
          surface: "data-product" as const,
          title: values.name || "New Data Product",
          entityId: current.entityId,
          values: {
            name: values.name,
            description: values.description,
            domains: values.domains.map((d) => d.term),
            glossaryTerms: values.glossaryTerms.map((g) => g.term),
            sql: values.sql,
            ...Object.fromEntries(optional),
          },
          validation: {
            missingFields: current.missingFields,
            errors: current.errors,
          },
          metadata: {
            tablesOnCanvas,
            result,
            needsSource: rows
              .filter((row) => row.source.kind === "none")
              .map((row) => row.name),
            availableDomains: (current.options?.domains ?? []).map((d) => ({
              id: d.id,
              key: d.key,
              term: d.term,
            })),
            availableTeams: (current.options?.groups ?? []).map((g) => ({
              id: g.id,
              name: g.name,
            })),
            canPublish: Boolean(current.options?.canPublish),
            review: current.preview
              ? {
                  canPublish: current.preview.canPublish,
                  needsConsent: current.preview.needsConsent,
                  columns: current.preview.columns.map((c) => ({
                    name: c.name,
                    type: c.type,
                    floor: c.floor,
                  })),
                  inputs: current.preview.inputs.map((i) => ({
                    sqlName: i.sqlName,
                    consent: i.consent.status,
                    blocked: i.blocked,
                  })),
                  problems: current.preview.problems,
                }
              : null,
          },
        };
      },
      applyAction: async (action: AssistantUiAction): Promise<string | void> => {
        const current = ref.current;
        if (action.type === "set_sql") {
          current.design.applySql(action.sql);
          return;
        }
        if (action.type === "set_result") {
          await applySetResult(current.design.store, action, async (text) => {
            const found = await resolveGlossaryTerms(
              [text],
              current.values.glossaryTerms,
            );
            return found?.[0] ?? null;
          });
          return;
        }
        if (action.type === "patch_fields") {
          for (const patch of action.patches) {
            await current.onPatchField(patch.path, patch.value);
          }
          return;
        }
        if (action.type === "save_data_product") {
          return current.onSaveDataProduct({ intent: action.intent });
        }
      },
      snapshotFor: (actions: AssistantUiAction[]): DataProductChangeSnapshot => {
        const current = ref.current;
        const paths = new Set<string>();
        let touchesCanvas = false;
        for (const action of actions) {
          if (action.type === "set_sql" || action.type === "set_result") {
            touchesCanvas = true;
          }
          if (action.type === "patch_fields") {
            action.patches.forEach((patch) => paths.add(patch.path));
          }
        }
        const fields: DataProductChangeSnapshot["fields"] = [];
        for (const path of paths) {
          const { known, value } = currentFieldValue(current.values, path);
          if (known) fields.push({ path, value });
        }
        return {
          canvas: touchesCanvas ? current.design.snapshot() : null,
          fields,
        };
      },
      restoreSnapshot: async (previous: unknown) => {
        const { canvas, fields } = previous as DataProductChangeSnapshot;
        const current = ref.current;
        if (canvas) current.design.restore(canvas);
        for (const field of fields) {
          await current.onPatchField(field.path, field.value);
        }
      },
    }),
    [t],
  );

  return {
    ...surface,
    subject: snapshot.entityId,
    draftKey: snapshot.draftKey,
    title: snapshot.values.name.trim() || t("embeddedAssistant.dataProduct.untitled"),
    state: draft
      ? t("embeddedAssistant.dataProduct.draft")
      : snapshot.values.portName,
    canEdit: snapshot.canEdit,
    greeting,
    fingerprint,
    currentSql: snapshot.values.sql,
  };
}
