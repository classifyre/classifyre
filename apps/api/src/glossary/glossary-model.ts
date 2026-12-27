import type {
  GlossaryBaseType,
  GlossaryModelKind,
  GlossaryMultiplicity,
  GlossaryStatus,
} from '@prisma/client';
import { keyBase } from './glossary-norm';

/**
 * Business objects, value types and their properties
 * (docs/prd/semantic_layer/03): the rules. Pure: no database, no person.
 */
export const PROPERTY_NAME = /^[a-z][a-z0-9_]{0,62}$/;
export const MAX_PROPERTIES = 200;
export const MAX_READING = 200;
/** As deep as "include narrower" goes (SL1 R5). */
const MAX_DEPTH = 10;

export const DEFAULT_READING = '{object} has {value}';

/** A term as the model sees it. */
export interface ModelTerm {
  id: string;
  key: string;
  term: string;
  modelKind: GlossaryModelKind | null;
  valueBase: GlossaryBaseType | null;
  status: GlossaryStatus;
}

export interface ModelProperty {
  id: string;
  objectTermId: string;
  name: string;
  label: string;
  valueTermId: string | null;
  baseType: GlossaryBaseType | null;
  reading: string | null;
  multiplicity: GlossaryMultiplicity;
  identifies: boolean;
  status: GlossaryStatus;
}

export interface Model<
  T extends ModelTerm = ModelTerm,
  P extends ModelProperty = ModelProperty,
> {
  terms: ReadonlyMap<string, T>;
  /** Broader term ids, approved relations only. */
  broader: ReadonlyMap<string, readonly string[]>;
  /** Own properties of an object, by its id. */
  properties: ReadonlyMap<string, readonly P[]>;
}

/** `Bestellt am` → `bestellt_am`; what the files and the agents call it. */
export function propertyNameFor(label: string): string {
  // `keyBase` says "term" where no letter is left to write (Cyrillic, 日本語).
  const base = keyBase(label).replace(/-/g, '_');
  if (base === 'term' && !/term/i.test(label)) return 'property';
  const name = /^[a-z]/.test(base) ? base : `p_${base}`;
  // Leaves room for `_2`.
  return name.slice(0, 58).replace(/_+$/, '');
}

const KIND_WORDS = {
  OBJECT: 'a business object',
  VALUE: 'a value type',
  WORD: 'a word',
} as const;

export const kindWords = (kind: GlossaryModelKind | null | undefined) =>
  KIND_WORDS[kind ?? 'WORD'];

/**
 * B3: objects are only narrower than objects, value types only narrower than
 * value types. A word can be narrower than anything.
 */
export function broaderProblem(
  from: { term?: string; modelKind?: GlossaryModelKind | null },
  to: { term?: string; modelKind?: GlossaryModelKind | null },
): string | null {
  if (!from.modelKind || from.modelKind === to.modelKind) return null;
  const only =
    from.modelKind === 'OBJECT'
      ? 'A business object can only be narrower than another business object'
      : 'A value type can only be narrower than another value type';
  return to.term ? `${only}; "${to.term}" is ${kindWords(to.modelKind)}` : only;
}

/** What is wrong with a property on its own; null when nothing is. */
export function propertyProblem(
  property: Pick<
    ModelProperty,
    'name' | 'label' | 'reading' | 'multiplicity' | 'identifies' | 'baseType'
  >,
  value: Pick<ModelTerm, 'term' | 'modelKind' | 'status'> | null,
): string | null {
  if (!property.label) return 'A property needs a name people read';
  if (!PROPERTY_NAME.test(property.name)) {
    return `"${property.name}" cannot be the name of a property: use small letters, digits and _, starting with a letter`;
  }
  if ((value === null) === (property.baseType === null)) {
    return 'A property holds either a term or a plain type';
  }
  if (value && !value.modelKind) {
    return `"${value.term}" is a word. A property holds a business object, a value type or a plain type`;
  }
  if (value?.status === 'DEPRECATED') {
    return `"${value.term}" is deprecated`;
  }
  if (property.identifies && property.multiplicity === 'MANY') {
    return 'What identifies an object has one value, not several';
  }
  if (property.reading !== null) {
    if (property.reading.length > MAX_READING) {
      return `How a property reads has at most ${MAX_READING} characters`;
    }
    const roles = property.reading.match(/\{[^}]*\}/g) ?? [];
    if (
      roles.length !== 2 ||
      !roles.includes('{object}') ||
      !roles.includes('{value}')
    ) {
      return 'How a property reads names {object} and {value} once each';
    }
  }
  return null;
}

/** "Customer belongs to Region". */
export function readsAs(
  reading: string | null,
  object: string,
  value: string,
): string {
  return (reading ?? DEFAULT_READING).replace(
    /\{(object|value)\}/g,
    (_, role) => (role === 'object' ? object : value),
  );
}

/** Every broader term, nearest first, each once; a circle ends the walk. */
export function broaderOf(model: Model, id: string): string[] {
  const seen = new Set([id]);
  const out: string[] = [];
  let level = [id];
  for (let depth = 0; level.length && depth < MAX_DEPTH; depth += 1) {
    level = level.flatMap((at) =>
      [...(model.broader.get(at) ?? [])].filter((next) => {
        if (seen.has(next)) return false;
        seen.add(next);
        out.push(next);
        return true;
      }),
    );
  }
  return out;
}

/** Properties from broader objects; a nearer one of the same name wins. */
export function inheritedProperties<
  T extends ModelTerm,
  P extends ModelProperty,
>(model: Model<T, P>, id: string): { property: P; from: T }[] {
  const names = new Set(
    (model.properties.get(id) ?? []).map((own) => own.name.toLowerCase()),
  );
  const out: { property: P; from: T }[] = [];
  for (const above of broaderOf(model, id)) {
    const from = model.terms.get(above);
    if (from?.modelKind !== 'OBJECT') continue;
    for (const property of model.properties.get(above) ?? []) {
      const name = property.name.toLowerCase();
      if (property.status !== 'APPROVED' || names.has(name)) continue;
      names.add(name);
      out.push({ property, from });
    }
  }
  return out;
}

/**
 * B1: what makes one of them that one, own or inherited. `drafts` also counts
 * own proposals, which are approved together with their object.
 */
export function isIdentified(
  model: Model,
  id: string,
  { drafts = false } = {},
): boolean {
  return (
    (model.properties.get(id) ?? []).some(
      (own) => own.identifies && (own.status === 'APPROVED' || drafts),
    ) ||
    inheritedProperties(model, id).some(({ property }) => property.identifies)
  );
}

/** B2: the plain type of a value type, its own or a broader one's. */
export function baseTypeOf(model: Model, id: string): GlossaryBaseType | null {
  for (const at of [id, ...broaderOf(model, id)]) {
    const term = model.terms.get(at);
    if (term?.modelKind === 'VALUE' && term.valueBase) return term.valueBase;
  }
  return null;
}
