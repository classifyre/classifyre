import { BadRequestException, HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { GlossaryModelService } from '../glossary/glossary-model.service';
import type { GlossaryService } from '../glossary/glossary.service';
import type {
  GlossaryPropertyDto,
  ModelObjectDto,
} from '../glossary/dto/glossary-model.dto';
import type { HeldObjectDto } from '../data-products/product-semantics.dto';

/**
 * Business objects for AI agents (docs/prd/semantic_layer/03 §6): what they
 * are, how they belong together and which tables hold them. An agent may
 * propose one; people decide in the review queue.
 */
const AT_ONCE = 50;

const property = z.strictObject({
  label: z
    .string()
    .min(1)
    .max(120)
    .describe('As people read it: "Order date".'),
  name: z
    .string()
    .max(63)
    .optional()
    .describe(
      'Small letters, digits and _; made from the label when left out.',
    ),
  description: z.string().max(2000).optional(),
  baseType: z
    .enum([
      'TEXT',
      'INTEGER',
      'NUMBER',
      'DECIMAL',
      'BOOLEAN',
      'DATE',
      'DATETIME',
    ])
    .optional()
    .describe('For a plain value. Give this or valueTerm.'),
  valueTerm: z
    .string()
    .max(120)
    .optional()
    .describe(
      'Key of another business object or of a value type, for a link: an order belongs to a customer.',
    ),
  reading: z
    .string()
    .max(200)
    .optional()
    .describe('The sentence it makes: "{object} belongs to {value}".'),
  multiplicity: z
    .enum(['ONE', 'ONE_UNIQUE', 'MANY'])
    .optional()
    .describe('How many values one object has. Default ONE.'),
  identifies: z
    .boolean()
    .optional()
    .describe('Tells one object from another, such as a customer number.'),
  required: z.boolean().optional(),
});

export const businessObjectSchemas = {
  get_business_objects: z.strictObject({
    term: z
      .string()
      .max(200)
      .optional()
      .describe('Key, id or name of one business object.'),
    query: z
      .string()
      .max(200)
      .optional()
      .describe('Words in the name, the definition or a property.'),
    schemeKey: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  }),
  propose_business_object: z.strictObject({
    term: z
      .string()
      .min(1)
      .max(200)
      .describe('The name people use, in the singular: "Customer".'),
    definition: z.string().max(4000).optional(),
    schemeKey: z.string().max(100).optional(),
    properties: z.array(property).min(1).max(AT_ONCE),
  }),
};

type ProposeArgs = z.infer<
  typeof businessObjectSchemas.propose_business_object
>;
type GetArgs = z.infer<typeof businessObjectSchemas.get_business_objects>;

export interface BusinessObjectDeps {
  glossary: Pick<GlossaryService, 'upsert'>;
  /** Not there in slim servers of specs. */
  model?: Pick<GlossaryModelService, 'model' | 'create'>;
  /** Tables that hold objects, as far as the caller may know of them. */
  heldObjects?: () => Promise<HeldObjectDto[]>;
}

const modelOf = ({ model }: BusinessObjectDeps) => {
  if (!model) throw new Error('Business objects are not available here.');
  return model;
};

const said = (one: GlossaryPropertyDto) => ({
  name: one.name,
  label: one.label,
  readsAs: one.readsAs,
  ...(one.description ? { description: one.description } : {}),
  ...(one.valueTerm
    ? {
        valueTerm: one.valueTerm.key,
        isObject: one.valueTerm.modelKind === 'OBJECT',
      }
    : { baseType: one.baseType }),
  multiplicity: one.multiplicity,
  ...(one.identifies ? { identifies: true } : {}),
  ...(one.required ? { required: true } : {}),
  ...(one.from ? { inheritedFrom: one.from.key } : {}),
  ...(one.status === 'DRAFT' ? { status: 'DRAFT' } : {}),
});

const isCalled = (object: ModelObjectDto, wanted: string) =>
  object.id === wanted ||
  object.key === wanted.trim().toLowerCase() ||
  object.term.toLowerCase() === wanted.trim().toLowerCase();

function mentions(object: ModelObjectDto, query: string): boolean {
  const text = [
    object.term,
    object.key,
    object.definition ?? '',
    ...object.properties.flatMap(({ name, label }) => [name, label]),
  ]
    .join('\n')
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export async function getBusinessObjects(
  deps: BusinessObjectDeps,
  args: GetArgs,
) {
  const [all, held] = await Promise.all([
    modelOf(deps).model(args.schemeKey),
    deps.heldObjects?.() ?? [],
  ]);
  const found = all.objects.filter(
    (object) =>
      (!args.term || isCalled(object, args.term)) &&
      (!args.query || mentions(object, args.query)),
  );
  const shown = found.slice(0, args.limit ?? AT_ONCE);
  return {
    total: found.length,
    businessObjects: shown.map((object) => ({
      key: object.key,
      term: object.term,
      definition: object.definition,
      status: object.status,
      ...(object.scheme ? { scheme: object.scheme.key } : {}),
      ...(object.broader.length
        ? { broader: object.broader.map(({ key }) => key) }
        : {}),
      properties: object.properties.map(said),
      tables: held
        .filter(({ termKey }) => termKey === object.key)
        .map(({ product, table, properties }) => ({
          dataProduct: product.slug,
          table: table.sqlName,
          columns: Object.fromEntries(
            properties.map(({ name, column }) => [name, column]),
          ),
        })),
    })),
    ...(shown.length < found.length
      ? {
          note: `Only ${shown.length} of ${found.length}: search with query or term.`,
        }
      : {}),
  };
}

export async function proposeBusinessObject(
  deps: BusinessObjectDeps,
  args: ProposeArgs,
  actor: string,
) {
  const model = modelOf(deps);
  const { properties } = args;
  // Without a scheme the glossary looks everywhere for the name, and so do we.
  const before = (await model.model(args.schemeKey)).objects.find((object) =>
    isCalled(object, args.term),
  );
  const next =
    'Nothing is in force yet. Tell the person that the proposal waits in the review queue of the glossary.';
  if (!before) {
    const { merged, ...term } = (await deps.glossary.upsert({
      term: args.term,
      definition: args.definition,
      schemeKey: args.schemeKey,
      modelKind: 'OBJECT',
      properties,
      origin: 'AGENT',
      author: actor,
    })) as Awaited<ReturnType<GlossaryService['upsert']>> & {
      merged?: boolean;
    };
    if (!merged) {
      return {
        key: term.key,
        term: term.term,
        proposed: properties.map(({ label }) => label),
        ...(properties.some(({ identifies }) => identifies)
          ? {}
          : {
              missing:
                'No property tells one object from another. It cannot be approved without one.',
            }),
        next,
      };
    }
    return { ...(await each(model, term.key, properties, actor)), next };
  }
  return { ...(await each(model, before.key, properties, actor)), next };
}

/** What is there stays as it is; every property is a proposal of its own. */
async function each(
  model: Pick<GlossaryModelService, 'create'>,
  key: string,
  properties: ProposeArgs['properties'],
  actor: string,
) {
  const proposed: string[] = [];
  const refused: { label: string; why: string }[] = [];
  for (const one of properties) {
    try {
      await model.create(key, { ...one, origin: 'AGENT', actor });
      proposed.push(one.label);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      refused.push({ label: one.label, why: error.message });
    }
  }
  if (!proposed.length) {
    throw new BadRequestException(
      `Nothing was proposed. ${refused.map(({ label, why }) => `${label}: ${why}`).join(' ')}`,
    );
  }
  return {
    key,
    isThere: true,
    proposed,
    ...(refused.length ? { refused } : {}),
  };
}
