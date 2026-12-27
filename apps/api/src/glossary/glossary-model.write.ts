import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type {
  GlossaryBaseType,
  GlossaryModelKind,
  GlossaryMultiplicity,
  GlossaryTerm,
  Prisma,
} from '@prisma/client';
import type { PrismaService } from '../prisma.service';
import {
  baseTypeOf,
  broaderProblem,
  inheritedProperties,
  isIdentified,
  kindWords,
  MAX_PROPERTIES,
  propertyNameFor,
  propertyProblem,
} from './glossary-model';
import {
  loadModel,
  productsHolding,
  type StoredModel,
  type StoredTerm,
} from './glossary-model.store';

export interface PropertyInput {
  /** What files and agents call it; made from `label` when left out. */
  name?: string;
  label: string;
  description?: string | null;
  /** Id or key of a business object or value type; or `baseType`. */
  valueTerm?: string | null;
  baseType?: GlossaryBaseType | null;
  reading?: string | null;
  multiplicity?: GlossaryMultiplicity;
  identifies?: boolean;
  required?: boolean;
}

export type PropertyFields = Pick<
  Prisma.GlossaryPropertyUncheckedCreateInput,
  | 'name'
  | 'label'
  | 'description'
  | 'valueTermId'
  | 'baseType'
  | 'reading'
  | 'multiplicity'
  | 'identifies'
  | 'required'
>;

export const NOT_IDENTIFIED = (term: string) =>
  `"${term}" needs a property that identifies it before it is approved: what makes one of them that one, such as a number`;

const quoted = (names: readonly string[]) =>
  names.map((name) => `"${name}"`).join(', ');

function findModelTerm(
  model: StoredModel,
  idOrKey: string,
): StoredTerm | undefined {
  const key = idOrKey.trim().toLowerCase();
  const terms = [...model.terms.values()];
  return (
    model.terms.get(idOrKey.trim()) ??
    terms.find((term) => term.key === key) ??
    terms.find((term) => term.previousKeys.includes(key))
  );
}

/**
 * The columns of a property, checked against the rules and the names its
 * object already has. `propertyId`: the one being changed.
 */
export async function propertyFields(
  prisma: Pick<PrismaService, 'glossaryTerm'>,
  model: StoredModel,
  object: { id: string | null; term: string },
  input: PropertyInput,
  taken: readonly { name: string }[] = [],
  propertyId?: string,
): Promise<PropertyFields> {
  let value: StoredTerm | null = null;
  if (input.valueTerm) {
    value = findModelTerm(model, input.valueTerm) ?? null;
    if (!value) {
      const word = await prisma.glossaryTerm.findFirst({
        where: {
          OR: [
            { id: input.valueTerm },
            { key: input.valueTerm.trim().toLowerCase() },
          ],
        },
        select: { term: true },
      });
      throw word
        ? new BadRequestException(
            `"${word.term}" is a word. A property holds a business object, a value type or a plain type`,
          )
        : new NotFoundException(`Glossary term ${input.valueTerm} not found`);
    }
  }
  const own = [
    ...(object.id ? (model.properties.get(object.id) ?? []) : []),
    ...taken,
  ].filter((entry) => !('id' in entry && entry.id === propertyId));
  const inherited = object.id ? inheritedProperties(model, object.id) : [];
  const names = new Map<string, string | null>([
    ...inherited.map(
      ({ property, from }) => [property.name.toLowerCase(), from.term] as const,
    ),
    ...own.map((property) => [property.name.toLowerCase(), null] as const),
  ]);

  const label = input.label.trim();
  let name = input.name?.trim() ?? '';
  if (!name) {
    const base = propertyNameFor(label);
    name = base;
    for (let n = 2; names.has(name); n += 1) name = `${base}_${n}`;
  } else if (names.has(name.toLowerCase())) {
    const from = names.get(name.toLowerCase());
    throw new ConflictException(
      from
        ? `"${object.term}" already has "${name}" from "${from}"`
        : `"${object.term}" already has a property "${name}"`,
    );
  }
  if (own.length >= MAX_PROPERTIES) {
    throw new BadRequestException(
      `A business object has at most ${MAX_PROPERTIES} properties`,
    );
  }
  const identifies = input.identifies ?? false;
  const fields = {
    name,
    label,
    description: input.description?.trim() || null,
    valueTermId: value?.id ?? null,
    baseType: input.baseType ?? null,
    reading: input.reading?.trim() || null,
    multiplicity: input.multiplicity ?? 'ONE',
    identifies,
    // What tells them apart is never left empty.
    required: identifies || (input.required ?? false),
  };
  const problem = propertyProblem(fields, value);
  if (problem) throw new BadRequestException(problem);
  return fields;
}

/** Refuses what a change of kind would leave broken: B2, B3 and B6. */
export async function assertModelKind(
  prisma: PrismaService,
  model: StoredModel,
  term: string,
  existing: GlossaryTerm | null,
  next: {
    modelKind: GlossaryModelKind | null;
    valueBase: GlossaryBaseType | null;
  },
): Promise<void> {
  if (existing && (existing.modelKind ?? null) !== next.modelKind) {
    await assertCanLeave(prisma, existing, next.modelKind);
    const relations = await prisma.glossaryRelation.findMany({
      where: {
        type: 'BROADER',
        OR: [{ fromTermId: existing.id }, { toTermId: existing.id }],
      },
      select: {
        id: true,
        fromTermId: true,
        from: { select: { key: true, term: true, modelKind: true } },
        to: { select: { key: true, term: true, modelKind: true } },
      },
    });
    const own = { term, modelKind: next.modelKind };
    const broken = relations.flatMap((relation) => {
      const isFrom = relation.fromTermId === existing.id;
      const problem = isFrom
        ? broaderProblem(own, relation.to)
        : broaderProblem(relation.from, own);
      return problem
        ? [{ id: relation.id, other: isFrom ? relation.to : relation.from }]
        : [];
    });
    if (broken.length) {
      const others = broken.map(({ other }) => other.term);
      throw new ConflictException({
        message: `"${term}" cannot become ${kindWords(next.modelKind)} while it is narrower or broader than ${quoted(others)}: both sides have to be the same. Change ${others.length === 1 ? 'that term' : 'those terms'} first, or remove the relation.`,
        relations: broken.map(({ id, other }) => ({ id, term: other.key })),
      });
    }
  }
  if (
    next.modelKind === 'VALUE' &&
    !next.valueBase &&
    !(existing && baseTypeOf(withoutOwnBase(model, existing.id), existing.id))
  ) {
    throw new BadRequestException(
      `The value type "${term}" needs a plain type: text, number, date and so on`,
    );
  }
}

/** The model as if the term's own plain type were gone. */
function withoutOwnBase(model: StoredModel, id: string): StoredModel {
  const own = model.terms.get(id);
  if (!own) return model;
  return {
    ...model,
    terms: new Map(model.terms).set(id, { ...own, valueBase: null }),
  };
}

/** Names the products people can see; of a draft only that there is one. */
function assertHeldByNone(
  holding: { name: string; published: boolean }[],
  how: string,
): void {
  if (!holding.length) return;
  const names = holding.filter((p) => p.published).map((p) => p.name);
  const hidden = holding.length - names.length;
  const list = [
    ...(names.length ? [quoted(names)] : []),
    ...(hidden ? [`${hidden} not published yet`] : []),
  ].join(' and ');
  throw new ConflictException({
    message: `Data Products ${how}: ${list}. Change that there first.`,
    products: names,
  });
}

/** A property that a table of a Data Product has a column for stays (B6). */
export async function assertPropertyCanLeave(
  prisma: PrismaService,
  property: { id: string; label: string },
): Promise<void> {
  assertHeldByNone(
    await productsHolding(prisma, 'property', [property.id]),
    `have a column for "${property.label}"`,
  );
}

/** A term that is used as what it is cannot stop being that, or go away. */
export async function assertCanLeave(
  prisma: PrismaService,
  term: GlossaryTerm,
  next: GlossaryModelKind | null | 'deleted',
): Promise<void> {
  if (!term.modelKind) return;
  if (term.modelKind === 'OBJECT') {
    assertHeldByNone(
      await productsHolding(prisma, 'object', [term.key, ...term.previousKeys]),
      `say one of their tables holds "${term.term}"`,
    );
    if (next !== 'deleted') {
      const own = await prisma.glossaryProperty.count({
        where: { objectTermId: term.id },
      });
      if (own) {
        throw new ConflictException(
          `"${term.term}" has ${own} ${own === 1 ? 'property' : 'properties'}. Remove ${own === 1 ? 'it' : 'them'} first.`,
        );
      }
    }
  }
  if (next === null || next === 'deleted') {
    const using = await prisma.glossaryProperty.findMany({
      where: { valueTermId: term.id, objectTermId: { not: term.id } },
      select: { label: true, object: { select: { term: true } } },
      take: 10,
    });
    if (using.length) {
      throw new ConflictException(
        `"${term.term}" is what these properties hold: ${using
          .map((property) => `${property.object.term} › ${property.label}`)
          .join(', ')}. Change them first.`,
      );
    }
  }
}

/** B1 for a term that is about to be approved. */
export async function assertCanApprove(
  prisma: PrismaService,
  term: GlossaryTerm,
): Promise<void> {
  if (term.modelKind !== 'OBJECT') return;
  if (!isIdentified(await loadModel(prisma), term.id, { drafts: true })) {
    throw new ConflictException({
      message: NOT_IDENTIFIED(term.term),
      code: 'OBJECT_NOT_IDENTIFIED',
    });
  }
}

/** What identifies a proposed object is approved together with it. */
export const approveIdentity = (actor: string) => ({
  properties: {
    updateMany: {
      where: { identifies: true, status: 'DRAFT' as const },
      data: {
        status: 'APPROVED' as const,
        approvedBy: actor,
        approvedAt: new Date(),
      },
    },
  },
});
