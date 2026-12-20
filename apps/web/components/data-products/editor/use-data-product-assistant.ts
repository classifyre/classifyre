"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import type { AssistantUiAction } from "@workspace/api-client";
import {
  resultRows,
  type DescribedColumn,
  type ResultSource,
} from "@/components/visual-schema/lib/result-spec";
import { applySetResult } from "@/lib/assistant-set-result";
import {
  useRegisterAssistantBridge,
  type AssistantPageBridge,
} from "@/components/assistant-workflow-provider";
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
  contextKey: "data-product.create" | "data-product.edit";
  entityId: string | null;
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
  onSaveDataProduct?: (input: {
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

/**
 * Registers the live Data Product create/edit page with the Assistant so it
 * sees the current canvas SQL, form values and validation, updates the canvas
 * immediately on `set_sql`, patches fields on `patch_fields`, and saves on confirm.
 */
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

export function useDataProductAssistant(
  snapshot: DataProductAssistantSnapshot,
) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const ref = React.useRef(snapshot);
  ref.current = snapshot;
  const pathnameRef = React.useRef(pathname);
  pathnameRef.current = pathname;

  const bridge = React.useMemo<AssistantPageBridge>(
    () => ({
      contextKey: snapshot.contextKey,
      canOpen: snapshot.canEdit,
      // A saved product can be opened again: undo survives a reload there.
      pageId: snapshot.entityId ? `data-product:${snapshot.entityId}` : null,
      fieldLabel: (path) => (FIELD_LABELS[path] ? t(FIELD_LABELS[path]) : null),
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
        const tablesOnCanvas = current.design.spec.tables.map((tbl) => ({
          sqlName: tbl.sqlName,
          alias: tbl.alias,
          keep: tbl.keep,
          filters: tbl.filters,
        }));
        return {
          key: current.contextKey,
          route: pathnameRef.current || "/data-products",
          title:
            current.contextKey === "data-product.create"
              ? "New Data Product"
              : `Edit ${current.values.name || "Data Product"}`,
          entityId: current.entityId,
          values: {
            name: current.values.name,
            ...(current.values.slug !== undefined
              ? { slug: current.values.slug }
              : {}),
            ...(current.values.portName !== undefined
              ? { portName: current.values.portName }
              : {}),
            description: current.values.description,
            domains: current.values.domains.map((d) => d.term),
            glossaryTerms: current.values.glossaryTerms.map((g) => g.term),
            sql: current.values.sql,
            ...(current.values.intendedAudience !== undefined
              ? { intendedAudience: current.values.intendedAudience }
              : {}),
            ...(current.values.freshnessTarget !== undefined
              ? { freshnessTarget: current.values.freshnessTarget }
              : {}),
            ...(current.values.supportChannel !== undefined
              ? { supportChannel: current.values.supportChannel }
              : {}),
            ...(current.values.instructions !== undefined
              ? { instructions: current.values.instructions }
              : {}),
            ...(current.values.constraints !== undefined
              ? { constraints: current.values.constraints }
              : {}),
            ...(current.values.tags !== undefined
              ? { tags: current.values.tags }
              : {}),
            ...(current.values.owningGroupId !== undefined
              ? { owningGroupId: current.values.owningGroupId }
              : {}),
          },
          schema: null,
          validation: {
            isValid:
              current.missingFields.length === 0 && current.errors.length === 0,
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
      applyAction: async (action: AssistantUiAction) => {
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
        }
      },
      snapshotFor: (
        actions: AssistantUiAction[],
      ): DataProductChangeSnapshot => {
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
      saveDataProduct: snapshot.onSaveDataProduct
        ? (input) => ref.current.onSaveDataProduct!(input)
        : undefined,
    }),
    // Re-register only if contextKey, entityId, or editability changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot.contextKey, snapshot.entityId, snapshot.canEdit, t],
  );

  useRegisterAssistantBridge(snapshot.canEdit ? bridge : null);
}
