import type {
  CreateGlossaryPropertyDto,
  GlossaryBaseType,
  GlossaryModelDto,
  GlossaryMultiplicity,
  GlossaryPropertyDto,
  HeldObjectDto,
  ModelObjectDto,
  ModelTermRefDto,
  ModelValueTypeDto,
  TermPropertiesDto,
  UpdateGlossaryPropertyDto,
} from "@workspace/api-client";
import { request } from "./semantic-api";

/**
 * Business objects of the glossary: what they are, their properties, and the
 * tables that hold them (docs/prd/semantic_layer/03, 05 §3–4).
 */
export type {
  GlossaryBaseType,
  GlossaryModelDto,
  GlossaryMultiplicity,
  GlossaryPropertyDto,
  HeldObjectDto,
  ModelObjectDto,
  ModelTermRefDto,
  ModelValueTypeDto,
  TermPropertiesDto,
};

export const BASE_TYPES = [
  "TEXT",
  "INTEGER",
  "NUMBER",
  "DECIMAL",
  "BOOLEAN",
  "DATE",
  "DATETIME",
] as const satisfies readonly GlossaryBaseType[];

export const MULTIPLICITIES = [
  "ONE",
  "ONE_UNIQUE",
  "MANY",
] as const satisfies readonly GlossaryMultiplicity[];

/** More boxes than this are a wall, not a drawing: choose a scheme first. */
export const MAX_DRAWN_OBJECTS = 200;

const propertiesOf = (term: string, id = "") =>
  `/glossary/terms/${encodeURIComponent(term)}/properties${id && `/${id}`}`;

export const getModel = (scheme?: string | null) =>
  request<GlossaryModelDto>("GET", "/glossary/model", { query: { scheme } });

export const getProperties = (term: string) =>
  request<TermPropertiesDto>("GET", propertiesOf(term));

export const createProperty = (term: string, body: CreateGlossaryPropertyDto) =>
  request<GlossaryPropertyDto>("POST", propertiesOf(term), { body });

export const updateProperty = (
  term: string,
  id: string,
  body: UpdateGlossaryPropertyDto,
) => request<GlossaryPropertyDto>("PATCH", propertiesOf(term, id), { body });

export const removeProperty = (term: string, id: string) =>
  request<{ deleted: boolean }>("DELETE", propertiesOf(term, id));

/** Tables of Data Products that hold business objects, as far as you see them. */
export const getHeldObjects = (term?: string) =>
  request<HeldObjectDto[]>("GET", "/data-products/held-objects", {
    query: { term },
  });

// ── what a property reads as ─────────────────────────────────────────────

const OBJECT = "{object}";
const VALUE = "{value}";

/** "is ordered by" of `{object} is ordered by {value}`; null when it "has". */
export function verbOf(reading: string | null | undefined): string | null {
  if (!reading) return null;
  const verb = reading
    .replace(OBJECT, "")
    .replace(VALUE, "")
    .replace(/\s+/g, " ")
    .trim();
  return verb || null;
}

/** The stored sentence for what somebody wrote between the two names. */
export function readingOf(verb: string): string | null {
  const words = verb.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  return words ? `${OBJECT} ${words} ${VALUE}` : null;
}

/** Whether the words stand between the two names, so one field can edit them. */
export const isPlainReading = (reading: string | null | undefined): boolean =>
  !reading || readingOf(verbOf(reading) ?? "") === reading;

// ── the drawing ──────────────────────────────────────────────────────────

export interface ModelLine {
  id: string;
  kind: "property" | "broader";
  from: string;
  to: string;
  /** The property's name, where the line leaves the box. */
  property: string | null;
  /** The property that identifies the other object, where it arrives. */
  toProperty: string | null;
  /** What it says; null for "is a". */
  label: string | null;
  proposed: boolean;
}

const identityOf = (object: ModelObjectDto): string | null =>
  object.properties.find((property) => property.identifies)?.name ?? null;

/** Lines between the objects in view; what leads outside stays in its box. */
export function modelLines(objects: readonly ModelObjectDto[]): ModelLine[] {
  const byId = new Map(objects.map((object) => [object.id, object]));
  return objects.flatMap((object) => [
    ...object.properties.flatMap((property): ModelLine[] => {
      const target = property.valueTerm && byId.get(property.valueTerm.id);
      return target && !property.from
        ? [
            {
              id: property.id,
              kind: "property",
              from: object.id,
              to: target.id,
              property: property.name,
              toProperty: identityOf(target),
              label: verbOf(property.reading) ?? property.label,
              proposed: property.status === "DRAFT",
            },
          ]
        : [];
    }),
    ...object.broader
      .filter((broader) => byId.has(broader.id))
      .map((broader): ModelLine => ({
        id: `${object.id}>${broader.id}`,
        kind: "broader",
        from: object.id,
        to: broader.id,
        property: null,
        toProperty: null,
        label: null,
        proposed: false,
      })),
  ]);
}

/** Objects whose name, key or properties have these words. */
export function searchObjects(
  objects: readonly ModelObjectDto[],
  query: string,
): ModelObjectDto[] {
  const words = query.trim().toLowerCase();
  if (!words) return [...objects];
  return objects.filter((object) =>
    [
      object.term,
      object.key,
      ...object.properties.flatMap((property) => [
        property.label,
        property.name,
      ]),
    ].some((text) => text.toLowerCase().includes(words)),
  );
}

/** Object key → the tables that hold it. */
export function holdersByTerm(
  held: readonly HeldObjectDto[],
): Map<string, HeldObjectDto[]> {
  const out = new Map<string, HeldObjectDto[]>();
  for (const one of held) {
    out.set(one.termKey, [...(out.get(one.termKey) ?? []), one]);
  }
  return out;
}
