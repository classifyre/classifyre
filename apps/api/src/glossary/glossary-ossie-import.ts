import type {
  GlossaryBaseType,
  GlossaryModelKind,
  GlossaryMultiplicity,
} from '@prisma/client';
import { isAbsoluteIri } from '../standards/ossie';
import type {
  ReadConcept,
  ReadOntology,
  ReadRelation,
} from '../standards/ossie-read';
import type {
  ImportScheme,
  ImportTerm,
  ParsedGlossaryFile,
} from './glossary-formats';
import {
  DEFAULT_READING,
  MAX_READING,
  PROPERTY_NAME,
  propertyNameFor,
} from './glossary-model';
import { isValidKey, keyBase } from './glossary-norm';
import { OSSIE_BASE, pascal } from './glossary-ossie';

/**
 * An Apache Ossie ontology as terms and properties of the glossary
 * (docs/prd/semantic_layer/04 §4). Rules are kept as they are written and
 * never run (03, B7). Pure: no database, no person.
 */
export const MAX_CONCEPTS = 2_000;
export const MAX_IMPORTED_PROPERTIES = 10_000;

const BASES = new Map(
  Object.entries(OSSIE_BASE).map(([base, name]) => [
    name,
    base as GlossaryBaseType,
  ]),
);

export interface ImportProperty {
  /** The row of the object in the file. */
  row: number;
  name: string;
  label: string;
  description: string | null;
  /** The row of what it holds, or a plain type. */
  valueRow: number | null;
  baseType: GlossaryBaseType | null;
  reading: string | null;
  multiplicity: GlossaryMultiplicity;
  identifies: boolean;
  required: boolean;
  sourceIri: string | null;
  extras: Record<string, unknown> | null;
  /** Why it is not taken over; it is only in the report then. */
  refused?: string;
}

export interface ParsedOntology extends ParsedGlossaryFile {
  properties: ImportProperty[];
  /** What the file says about itself that has no place here. */
  notes: string[];
}

const textOf = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** `NetAmount`, `net_amount` → "Net amount"; "IATA" stays as it is. */
function spoken(name: string): string {
  const words = name
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[\s_\-.]+/)
    .filter(Boolean)
    .map((word) => (/^\p{Lu}{2,}\d*$/u.test(word) ? word : word.toLowerCase()))
    .join(' ');
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}

const filled = (entries: Record<string, unknown>) => {
  const kept = Object.fromEntries(
    Object.entries(entries).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        !(Array.isArray(value) && !value.length),
    ),
  );
  return Object.keys(kept).length ? kept : null;
};

/** What is left of the annotations when ours are read. */
function otherAnnotations(
  annotations: Record<string, unknown> | undefined,
  own: readonly string[],
) {
  const left = Object.entries(annotations ?? {}).filter(
    ([name]) => !own.includes(name),
  );
  return left.length ? Object.fromEntries(left) : undefined;
}

/**
 * "{Customer} belongs to {Region}" → "{object} belongs to {value}"; null when
 * it does not name both once.
 */
export function readingOf(
  sentence: string,
  concept: string,
  role: { concept: string; name?: string },
): string | null {
  const names = [...sentence.matchAll(/\{([^{}:]+)(?::([^{}]+))?\}/g)];
  if (names.length !== 2) return null;
  const isValue = ([, of, as]: RegExpExecArray) =>
    of === role.concept &&
    (role.concept !== concept || (as !== undefined && as === role.name));
  const values = names.filter(isValue);
  // "{Person} knows {Person}": the first one is who it is about.
  const value =
    values.length === 1
      ? values[0]
      : role.concept === concept && !values.length
        ? names[1]
        : null;
  const object = names.find((one) => one !== value);
  if (!value || object?.[1] !== concept) return null;
  const reading = names
    .slice()
    .reverse()
    .reduce(
      (text, one) =>
        `${text.slice(0, one.index)}${one === value ? '{value}' : '{object}'}${text.slice(one.index + one[0].length)}`,
      sentence,
    );
  return reading.length <= MAX_READING ? reading : null;
}

export function fromOntology(
  document: ReadOntology,
  /** The terms go into a scheme somebody chose, not one named like the file. */
  chosenScheme = false,
): ParsedOntology {
  const { concepts, prefixes = {} } = document;
  const byName = new Map(concepts.map((concept) => [concept.name, concept]));
  const rowOf = new Map<string, number>();
  concepts.forEach(({ name }, i) => {
    if (!rowOf.has(name)) rowOf.set(name, i + 1);
  });
  const terms: ImportTerm[] = [];
  const properties: ImportProperty[] = [];
  const refused: ParsedOntology['refused'] = [];
  const notes: string[] = [];

  const schemeKey = keyBase(document.name);
  const inScheme = !chosenScheme && schemeKey !== 'glossary';
  const schemes: ImportScheme[] = inScheme
    ? [
        {
          key: schemeKey,
          name: spoken(document.name),
          ...(document.description
            ? { description: document.description }
            : {}),
        },
      ]
    : [];

  /** A full address; a short one is written out with the prefixes. */
  const addressOf = (iri: string | undefined): string | null => {
    if (!iri) return null;
    const at = iri.indexOf(':');
    const prefix = iri.slice(0, at);
    const base = Object.hasOwn(prefixes, prefix) ? prefixes[prefix] : null;
    const full = at > 0 && base ? `${base}${iri.slice(at + 1)}` : iri;
    return isAbsoluteIri(full) ? full : null;
  };

  /** The plain type under a value type, over any number of steps. */
  const baseOf = (concept: ReadConcept): GlossaryBaseType | null => {
    const seen = new Set<string>();
    const open = [concept];
    for (let at = open.shift(); at; at = open.shift()) {
      if (seen.has(at.name)) continue;
      seen.add(at.name);
      for (const above of at.extends ?? []) {
        const base = BASES.get(above);
        if (base) return base;
        const next = byName.get(above);
        if (next?.type === 'ValueType') open.push(next);
      }
    }
    return null;
  };

  const keys = new Map<string, string>();
  const taken = new Set<string>();
  for (const { name, annotations } of byName.values()) {
    const wanted = textOf(annotations?.key)?.toLowerCase();
    const base = wanted && isValidKey(wanted) ? wanted : keyBase(spoken(name));
    let key = base;
    for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
    taken.add(key);
    keys.set(name, key);
  }

  concepts.forEach((concept, i) => {
    const row = i + 1;
    const { name, annotations } = concept;
    if (rowOf.get(name) !== row) {
      refused.push({ row, reason: `"${name}" is in the file twice` });
      return;
    }
    const modelKind: GlossaryModelKind =
      concept.type === 'EntityType' ? 'OBJECT' : 'VALUE';
    const valueBase = modelKind === 'VALUE' ? baseOf(concept) : null;
    if (modelKind === 'VALUE' && !valueBase) {
      refused.push({
        row,
        reason: `The value type "${name}" does not say whether it is a text, a number or a date`,
      });
      return;
    }
    const key = keys.get(name)!;
    const above = (concept.extends ?? []).filter((one) => !BASES.has(one));
    const broader = above.filter(
      (one) => byName.get(one)?.type === concept.type,
    );
    const sourceIri = addressOf(concept.iri);
    // Relationships with no or several further ends have no form here.
    const others = (concept.relationships ?? []).filter(
      ({ roles }) => roles?.length !== 1,
    );
    const modelExtras = filled({
      name: pascal(key) === name ? null : name,
      extends: above.filter((one) => !broader.includes(one)),
      requires: concept.requires,
      derived_by: concept.derived_by,
      relationships: others,
      iri: concept.iri && !sourceIri ? concept.iri : null,
      annotations: otherAnnotations(annotations, ['label', 'synonyms', 'key']),
    });
    const synonyms: unknown = annotations?.synonyms;
    terms.push({
      row,
      key,
      term: (textOf(annotations?.label) ?? spoken(name)).slice(0, 200),
      kind: 'CONCEPT',
      ...(inScheme ? { schemeKey } : {}),
      ...(concept.description ? { definition: concept.description } : {}),
      aliases: Array.isArray(synonyms)
        ? synonyms.flatMap((one) => textOf(one) ?? [])
        : [],
      codes: [],
      hiddenAliases: [],
      broader: broader.map((one) => keys.get(one)!),
      related: [],
      instanceOf: [],
      custom: [],
      ...(sourceIri ? { sourceIri } : {}),
      modelKind,
      valueBase,
      modelExtras,
    });
    if (modelKind !== 'OBJECT') return;
    const names = new Set<string>();
    for (const relation of concept.relationships ?? []) {
      properties.push(
        propertyOf(relation, {
          row,
          concept,
          names,
          addressOf,
          rowOf: (at) => rowOf.get(at) ?? null,
        }),
      );
    }
  });

  const rules = document.requires?.length ?? 0;
  if (rules) {
    notes.push(
      `${rules === 1 ? 'One rule' : `${rules} rules`} about the whole file ${rules === 1 ? 'is' : 'are'} not taken over`,
    );
  }
  return { schemes, terms, refused, properties: later(properties), notes };

  /** A value type refused further down in the file is known only now. */
  function later(all: ImportProperty[]): ImportProperty[] {
    const known = new Set(terms.map(({ row }) => row));
    return all.map((one) =>
      one.valueRow !== null && !known.has(one.valueRow)
        ? {
            ...one,
            refused: `What "${one.label}" holds is not taken over`,
          }
        : one,
    );
  }
}

function propertyOf(
  relation: ReadRelation,
  at: {
    row: number;
    concept: ReadConcept;
    names: Set<string>;
    addressOf: (iri: string | undefined) => string | null;
    rowOf: (concept: string) => number | null;
  },
): ImportProperty {
  const { concept, row } = at;
  const { annotations, roles = [] } = relation;
  const plain = PROPERTY_NAME.test(relation.name)
    ? relation.name
    : propertyNameFor(spoken(relation.name));
  let name = plain;
  for (let n = 2; at.names.has(name); n += 1) name = `${plain}_${n}`;
  const isIdentity = concept.identify_by?.includes(relation.name) ?? false;
  const [role] = roles;
  const baseType = (role && BASES.get(role.concept)) ?? null;
  const valueRow = role && !baseType ? at.rowOf(role.concept) : null;
  const [first, ...more] = relation.verbalizes;
  const reading = role && first ? readingOf(first, concept.name, role) : null;
  const sourceIri = at.addressOf(relation.iri);
  const multiplicity: GlossaryMultiplicity =
    relation.multiplicity === 'OneToOne'
      ? 'ONE_UNIQUE'
      : relation.multiplicity === 'ManyToOne'
        ? 'ONE'
        : 'MANY';
  const refused =
    roles.length !== 1
      ? 'It connects no or several things at once. It is kept as it is written and exported again'
      : !baseType && valueRow === null
        ? `"${role.concept}" is not in this file`
        : isIdentity && multiplicity === 'MANY'
          ? 'What identifies an object has one value, not several'
          : null;
  if (!refused) at.names.add(name);
  return {
    row,
    name,
    label: (textOf(annotations?.label) ?? spoken(relation.name)).slice(0, 200),
    description: textOf(relation.description),
    valueRow,
    baseType,
    reading: reading === DEFAULT_READING ? null : reading,
    multiplicity,
    identifies: isIdentity,
    required: isIdentity || annotations?.required === true,
    sourceIri,
    extras: filled({
      requires: relation.requires,
      derived_by: relation.derived_by,
      verbalizes: reading === null ? relation.verbalizes : more,
      iri: relation.iri && !sourceIri ? relation.iri : null,
      annotations: otherAnnotations(annotations, ['label', 'required']),
    }),
    ...(refused ? { refused } : {}),
  };
}

/** The rules of a file, as text for people; nothing here runs them. */
export function rulesOf(extras: unknown): string[] {
  if (typeof extras !== 'object' || extras === null) return [];
  const { requires, derived_by, relationships } = extras as Record<
    string,
    unknown
  >;
  const texts = (value: unknown) =>
    Array.isArray(value)
      ? value.map((one) =>
          typeof one === 'string' ? one : JSON.stringify(one),
        )
      : [];
  return [
    ...texts(requires),
    ...texts(derived_by),
    ...(Array.isArray(relationships) ? relationships : []).flatMap((one) =>
      texts((one as ReadRelation).verbalizes),
    ),
  ];
}
