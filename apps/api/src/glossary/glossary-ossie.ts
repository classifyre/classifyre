import type { GlossaryBaseType, GlossaryProperty } from '@prisma/client';
import {
  isAbsoluteIri,
  OSSIE_VERSION,
  type OssieConcept,
  type OssieConceptRelationship,
  type OssieOntology,
} from '../standards/ossie';
import { baseTypeOf, readsAs } from './glossary-model';
import type { StoredModel, StoredTerm } from './glossary-model.store';
import { keyBase } from './glossary-norm';

/**
 * Business objects as an Apache Ossie ontology
 * (docs/prd/semantic_layer/04 §3). Pure: no database, no person.
 */
export const OSSIE_BASE: Record<GlossaryBaseType, string> = {
  TEXT: 'String',
  INTEGER: 'Integer',
  NUMBER: 'Float',
  DECIMAL: 'Decimal',
  BOOLEAN: 'Boolean',
  DATE: 'Date',
  DATETIME: 'DateTime',
};

const BUILT_IN = new Set([...Object.values(OSSIE_BASE), 'Any']);

/** `net-revenue` → `NetRevenue`. */
export const pascal = (key: string): string =>
  key
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');

/** `net_amount` → `net amount`: what a name says on its own. */
export const spelledOut = (name: string): string =>
  name
    .replace(/[_\-.]+/g, ' ')
    .trim()
    .toLowerCase();

const saysMore = (label: string, name: string) =>
  spelledOut(label) !== spelledOut(name);

const extrasOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** What a file called it that brought it in, or its key. */
const plainName = ({ key, modelExtras }: StoredTerm): string => {
  const { name } = extrasOf(modelExtras);
  return typeof name === 'string' && name ? name : pascal(key);
};

/** Only what is approved is written; a value type also needs its plain type. */
export const isWritable = (model: StoredModel, term: StoredTerm): boolean =>
  term.status === 'APPROVED' &&
  term.kind === 'CONCEPT' &&
  (term.modelKind === 'OBJECT' ||
    (term.modelKind === 'VALUE' && baseTypeOf(model, term.id) !== null));

/**
 * What every term is called in a file. Worked out over the whole glossary, so
 * a term has the same name in every file: two equal names get their scheme in
 * front, and a number when that is not enough.
 */
export function conceptNames(model: StoredModel): Map<string, string> {
  const terms = [...model.terms.values()]
    .filter((term) => isWritable(model, term))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
  const wanted = new Map<string, number>();
  for (const term of terms) {
    const name = plainName(term);
    wanted.set(name, (wanted.get(name) ?? 0) + 1);
  }
  const taken = new Set(BUILT_IN);
  for (const [name, times] of wanted) if (times === 1) taken.add(name);
  const out = new Map<string, string>();
  for (const term of terms) {
    const plain = plainName(term);
    if (wanted.get(plain) === 1 && !BUILT_IN.has(plain)) {
      out.set(term.id, plain);
      continue;
    }
    const base = `${pascal(term.scheme?.key ?? 'term')}${plain}`;
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base}${n}`;
    taken.add(name);
    out.set(term.id, name);
  }
  return out;
}

export interface OntologyLeftOut {
  /** Business objects and value types that are not approved. */
  objects: number;
  /** Properties that are not approved, or hold something that is not. */
  properties: number;
}

export interface OntologyExport {
  /** Null when nothing is approved: a file needs at least one concept. */
  document: OssieOntology | null;
  leftOut: OntologyLeftOut;
}

/** The terms `wanted` and everything they need, as one document. */
export function toOntology(input: {
  name: string;
  description?: string | null;
  model: StoredModel;
  names: ReadonlyMap<string, string>;
  wanted: readonly StoredTerm[];
  /** Properties that are not for this file, and not counted either. */
  isMeant?: (property: GlossaryProperty) => boolean;
}): OntologyExport {
  const { model, names, isMeant = () => true } = input;
  // What a file said that has no form here goes back into the file of the
  // glossary; a Data Product only says what its tables hold.
  const withExtras = !input.isMeant;
  const idOf = new Map([...names].map(([id, name]) => [name, id]));
  const isKnown = (concept: unknown) =>
    typeof concept === 'string' &&
    (BUILT_IN.has(concept) || nameOf(idOf.get(concept) ?? '') !== null);
  const unwritten = new Set<string>();
  const dropped = new Set<string>();
  const objects: OssieConcept[] = [];
  const values: OssieConcept[] = [];
  const seen = new Set<string>();

  const nameOf = (id: string): string | null => {
    const name = names.get(id);
    if (name) {
      add(id);
      return name;
    }
    if (model.terms.has(id)) unwritten.add(id);
    return null;
  };

  const relationship = (
    concept: string,
    property: GlossaryProperty,
  ): OssieConceptRelationship[] => {
    if (!isMeant(property)) return [];
    const holds =
      property.status !== 'APPROVED'
        ? null
        : property.valueTermId
          ? nameOf(property.valueTermId)
          : property.baseType && OSSIE_BASE[property.baseType];
    if (!holds) {
      dropped.add(property.id);
      return [];
    }
    // "Employee reports to Employee": the second one needs a name of its own.
    const role = holds === concept ? property.name : null;
    const extras = withExtras ? extrasOf(property.extras) : {};
    const annotations = {
      ...extrasOf(extras.annotations),
      ...(saysMore(property.label, property.name)
        ? { label: property.label }
        : {}),
      // What identifies something is never left empty anyway.
      ...(property.required && !property.identifies ? { required: true } : {}),
    };
    return [
      {
        name: property.name,
        ...(property.description ? { description: property.description } : {}),
        roles: [{ concept: holds, ...(role ? { name: role } : {}) }],
        ...(property.multiplicity === 'MANY'
          ? {}
          : {
              multiplicity:
                property.multiplicity === 'ONE_UNIQUE'
                  ? ('OneToOne' as const)
                  : ('ManyToOne' as const),
            }),
        verbalizes: [
          readsAs(
            property.reading,
            `{${concept}}`,
            role ? `{${holds}:${role}}` : `{${holds}}`,
          ),
          ...listOf(extras.verbalizes),
        ],
        ...rulesFrom(extras),
        ...iriOf(property.sourceIri),
        ...(Object.keys(annotations).length ? { annotations } : {}),
      },
    ];
  };

  function add(id: string): void {
    const term = model.terms.get(id);
    const name = names.get(id);
    if (!term || !name || seen.has(id)) return;
    seen.add(id);
    const above = (model.broader.get(id) ?? []).flatMap((broader) => {
      const same = model.terms.get(broader)?.modelKind === term.modelKind;
      return (same && nameOf(broader)) || [];
    });
    const common = {
      name,
      ...(term.definition ? { description: term.definition } : {}),
    };
    const extras = withExtras ? extrasOf(term.modelExtras) : {};
    const more = {
      ...rulesFrom(extras),
      ...iriOf(term.sourceIri),
      ...annotationsOf(term, name, extrasOf(extras.annotations)),
    };
    if (term.modelKind === 'VALUE') {
      const base = OSSIE_BASE[baseTypeOf(model, id)!];
      values.push({
        ...common,
        type: 'ValueType',
        extends: above.length ? above : [base],
        ...more,
      });
      return;
    }
    // Its place comes before those it points at.
    const concept: OssieConcept = { ...common, type: 'EntityType' };
    objects.push(concept);
    const relationships = (model.properties.get(id) ?? []).flatMap((property) =>
      relationship(name, property),
    );
    const written = new Set(relationships.map((own) => own.name));
    for (const kept of listOf<OssieConceptRelationship>(extras.relationships)) {
      if (written.has(kept.name)) continue;
      if (!(kept.roles ?? []).every(({ concept: at }) => isKnown(at))) continue;
      relationships.push(kept);
    }
    const identifies = (model.properties.get(id) ?? [])
      .filter((own) => own.identifies && written.has(own.name))
      .map((own) => own.name);
    Object.assign(concept, {
      ...(above.length ? { extends: above } : {}),
      ...(identifies.length ? { identify_by: identifies } : {}),
      ...(relationships.length ? { relationships } : {}),
      ...more,
    });
  }

  for (const term of input.wanted) {
    if (isWritable(model, term)) add(term.id);
    else unwritten.add(term.id);
  }
  const concepts = [...values, ...objects];
  return {
    document: concepts.length
      ? {
          version: OSSIE_VERSION,
          name: input.name,
          ...(input.description ? { description: input.description } : {}),
          concepts,
        }
      : null,
    leftOut: { objects: unwritten.size, properties: dropped.size },
  };
}

/** An address is only passed on, never made up. */
const iriOf = (iri: string | null) =>
  iri && isAbsoluteIri(iri) ? { iri } : {};

const listOf = <T = string>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

/** As they were written; nothing here has read them (03, B7). */
const rulesFrom = ({ requires, derived_by }: Record<string, unknown>) => ({
  ...(listOf(requires).length ? { requires: listOf(requires) } : {}),
  ...(listOf(derived_by).length ? { derived_by: listOf(derived_by) } : {}),
});

function annotationsOf(
  term: StoredTerm,
  name: string,
  others: Record<string, unknown>,
) {
  const fromName = keyBase(name.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1-$2'));
  const annotations = {
    ...others,
    ...(saysMore(term.term, term.key) ? { label: term.term } : {}),
    ...(term.aliases.length ? { synonyms: term.aliases } : {}),
    // Only when the name does not lead back to it.
    ...(fromName === term.key ? {} : { key: term.key }),
  };
  return Object.keys(annotations).length ? { annotations } : {};
}
