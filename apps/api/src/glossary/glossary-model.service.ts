import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GlossaryBaseType,
  GlossaryOrigin,
  GlossaryProperty,
  GlossaryStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { recordGlossaryActivity } from './glossary-activity';
import { GlossaryRelationsService } from './glossary-relations.service';
import { GlossaryService } from './glossary.service';
import {
  baseTypeOf,
  inheritedProperties,
  isIdentified,
  readsAs,
} from './glossary-model';
import {
  loadModel,
  type StoredModel,
  type StoredTerm,
} from './glossary-model.store';
import {
  assertModelKind,
  assertPropertyCanLeave,
  propertyFields,
  type PropertyInput,
} from './glossary-model.write';
import {
  conceptNames,
  toOntology,
  type OntologyExport,
} from './glossary-ossie';
import { rulesOf } from './glossary-ossie-import';
import type {
  GlossaryModelDto,
  GlossaryPropertyDto,
  ModelTermRefDto,
  TermPropertiesDto,
} from './dto/glossary-model.dto';

/** What a model draws at once; more than that is asked to pick a scheme. */
export const MODEL_OBJECTS_MAX = 1_000;

export type { PropertyInput };

/** An object as something else reads it: a Data Product, an export, an agent. */
export interface BusinessObject {
  term: StoredTerm;
  properties: (GlossaryProperty & {
    value: StoredTerm | null;
    /** The plain type behind it; null when it points at another object. */
    base: GlossaryBaseType | null;
  })[];
}

/**
 * Business objects, value types and properties (docs/prd/semantic_layer/03).
 * The kind of a term is saved with the term, in `GlossaryService`.
 */
@Injectable()
export class GlossaryModelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly glossary: GlossaryService,
    private readonly relations: GlossaryRelationsService,
  ) {}

  /** What is known about a term, its own and what it inherits. */
  async properties(idOrKey: string): Promise<TermPropertiesDto> {
    const term = await this.glossary.resolveOrThrow(idOrKey);
    const model = await loadModel(this.prisma);
    return {
      term: this.glossary.summary(term),
      identified: isIdentified(model, term.id),
      baseType: baseTypeOf(model, term.id),
      rules: rulesOf(term.modelExtras),
      properties: this.viewsOf(model, term.id, term.term),
      usedBy: [...model.properties.values()].flat().flatMap((property) => {
        const object = model.terms.get(property.objectTermId);
        return property.valueTermId === term.id && object
          ? [this.view(model, object.term, property, object)]
          : [];
      }),
    };
  }

  /** Every business object with its properties, for the model view. */
  async model(schemeIdOrKey?: string): Promise<GlossaryModelDto> {
    const scheme = schemeIdOrKey
      ? await this.glossary.getScheme(schemeIdOrKey)
      : null;
    const model = await loadModel(this.prisma);
    const inScheme = [...model.terms.values()].filter(
      (term) => !scheme || term.schemeId === scheme.id,
    );
    const objects = inScheme.filter((term) => term.modelKind === 'OBJECT');
    return {
      total: objects.length,
      objects: objects.slice(0, MODEL_OBJECTS_MAX).map((term) => ({
        ...refOf(term),
        definition: term.definition,
        origin: term.origin,
        identified: isIdentified(model, term.id),
        broader: (model.broader.get(term.id) ?? []).flatMap((id) => {
          const above = model.terms.get(id);
          return above ? [refOf(above)] : [];
        }),
        properties: this.viewsOf(model, term.id, term.term),
      })),
      valueTypes: inScheme
        .filter((term) => term.modelKind === 'VALUE')
        .map((term) => ({
          ...refOf(term),
          definition: term.definition,
          baseType: baseTypeOf(model, term.id),
        })),
    };
  }

  /**
   * Approved objects with approved properties, their own first, by every key
   * they ever had: what a Data Product may say one of its tables holds.
   */
  async objects(): Promise<Map<string, BusinessObject>> {
    const model = await loadModel(this.prisma);
    const out = new Map<string, BusinessObject>();
    const terms = [...model.terms.values()].filter(
      (term) => term.modelKind === 'OBJECT' && term.status !== 'DRAFT',
    );
    for (const term of terms) {
      const own = (model.properties.get(term.id) ?? []).filter(
        (property) => property.status === 'APPROVED',
      );
      const inherited = inheritedProperties(model, term.id).map(
        ({ property }) => property,
      );
      const object: BusinessObject = {
        term,
        properties: [...own, ...inherited].map((property) => {
          const value = property.valueTermId
            ? (model.terms.get(property.valueTermId) ?? null)
            : null;
          return {
            ...property,
            value,
            base: value ? baseTypeOf(model, value.id) : property.baseType,
          };
        }),
      };
      for (const key of term.previousKeys)
        if (!out.has(key)) out.set(key, object);
      out.set(term.key, object);
    }
    return out;
  }

  /** The approved objects of a scheme, or of the glossary, as Ossie. */
  async ontology(schemeIdOrKey?: string): Promise<OntologyExport> {
    const scheme = schemeIdOrKey
      ? await this.glossary.getScheme(schemeIdOrKey)
      : null;
    const model = await loadModel(this.prisma);
    return toOntology({
      name: scheme?.key ?? 'glossary',
      description:
        scheme?.description ||
        (scheme ? `Business objects of ${scheme.name}.` : null),
      model,
      names: conceptNames(model),
      wanted: [...model.terms.values()].filter(
        (term) => !scheme || term.schemeId === scheme.id,
      ),
    });
  }

  /**
   * What a Data Product needs of the glossary for its files: the objects its
   * tables hold, with the properties it names. The scheme gives the document
   * its name when all of them are in one.
   */
  async ontologyOf(
    termIds: readonly string[],
    isMeant: (property: GlossaryProperty) => boolean,
    fallbackName: string,
  ): Promise<OntologyExport & { conceptOf: ReadonlyMap<string, string> }> {
    const model = await loadModel(this.prisma);
    const names = conceptNames(model);
    const wanted = termIds.flatMap((id) => model.terms.get(id) ?? []);
    const schemes = new Map(
      wanted.map(({ scheme }) => [scheme?.key ?? '', scheme]),
    );
    const [scheme] = schemes.size === 1 ? [...schemes.values()] : [null];
    return {
      ...toOntology({
        name: scheme?.key ?? fallbackName,
        description: scheme ? `Business objects of ${scheme.name}.` : null,
        model,
        names,
        wanted,
        isMeant,
      }),
      conceptOf: names,
    };
  }

  /** Approved objects by the name files give them → key. */
  async conceptKeys(): Promise<Map<string, string>> {
    const model = await loadModel(this.prisma);
    return new Map(
      [...conceptNames(model)].map(([id, name]) => [
        name,
        model.terms.get(id)!.key,
      ]),
    );
  }

  /** The ids of the approved ones among these keys, by key. */
  async approvedIds(keys: readonly string[]): Promise<Map<string, string>> {
    if (!keys.length) return new Map();
    const terms = await this.prisma.glossaryTerm.findMany({
      where: { key: { in: [...new Set(keys)] }, status: 'APPROVED' },
      select: { id: true, key: true },
    });
    return new Map(terms.map(({ id, key }) => [key, id]));
  }

  /** The keys of the approved ones among these terms, by id. */
  async approvedKeys(ids: readonly string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const terms = await this.prisma.glossaryTerm.findMany({
      where: { id: { in: [...new Set(ids)] }, status: 'APPROVED' },
      select: { id: true, key: true },
    });
    return new Map(terms.map(({ id, key }) => [id, key]));
  }

  // ── Changes ─────────────────────────────────────────────────────────────

  async create(
    idOrKey: string,
    input: PropertyInput & {
      origin: GlossaryOrigin;
      actor: string;
      /** People approve what they write, unless they ask for a proposal. */
      status?: GlossaryStatus;
      /** A verb between two objects that becomes this property. */
      relationId?: string;
    },
  ): Promise<GlossaryPropertyDto> {
    const term = await this.glossary.resolveOrThrow(idOrKey);
    if (term.kind !== 'CONCEPT') {
      throw new BadRequestException(
        'Only a concept has properties; an entity is one real thing.',
      );
    }
    const approved = input.origin !== 'AGENT' && input.status !== 'DRAFT';
    // A proposal may come first: accepting it makes the word an object.
    if (term.modelKind !== 'OBJECT' && (approved || term.modelKind)) {
      throw new ConflictException(
        `"${term.term}" is ${term.modelKind ? 'a value type' : 'a word'}. Only a business object has properties.`,
      );
    }
    const relation = input.relationId
      ? await this.verb(input.relationId, term.id)
      : null;
    const model = await loadModel(this.prisma);
    const fields = await propertyFields(this.prisma, model, term, {
      ...input,
      ...(relation
        ? {
            valueTerm: relation.toTermId,
            baseType: null,
            reading: input.reading ?? `{object} ${relation.label} {value}`,
          }
        : {}),
    });
    const property = await this.written(() =>
      this.prisma.glossaryProperty.create({
        data: {
          ...fields,
          objectTermId: term.id,
          origin: input.origin,
          createdBy: input.actor,
          status: approved ? 'APPROVED' : 'DRAFT',
          ...(approved
            ? { approvedBy: input.actor, approvedAt: new Date() }
            : {}),
        },
      }),
    );
    if (relation) await this.relations.remove(relation.id, input.actor);
    await this.record('PROPERTY_ADDED', property, input.actor, {
      status: property.status,
      ...(relation ? { fromRelation: relation.label } : {}),
    });
    return this.viewOf(property.id);
  }

  private async verb(relationId: string, termId: string) {
    const relation = await this.prisma.glossaryRelation.findUnique({
      where: { id: relationId },
    });
    if (!relation) {
      throw new NotFoundException(`Relation ${relationId} not found`);
    }
    if (relation.type !== 'CUSTOM' || relation.fromTermId !== termId) {
      throw new BadRequestException(
        'Only an own verb that starts at this term can become its property',
      );
    }
    return relation;
  }

  async update(
    idOrKey: string,
    propertyId: string,
    input: Partial<PropertyInput>,
    actor: string,
  ): Promise<GlossaryPropertyDto> {
    const property = await this.own(idOrKey, propertyId);
    const model = await loadModel(this.prisma);
    const term = await this.glossary.resolveOrThrow(property.objectTermId);
    const holdsAgain =
      input.valueTerm !== undefined || input.baseType !== undefined;
    const fields = await propertyFields(
      this.prisma,
      model,
      term,
      {
        name: input.name ?? property.name,
        label: input.label ?? property.label,
        description:
          input.description !== undefined
            ? input.description
            : property.description,
        valueTerm: holdsAgain
          ? (input.valueTerm ?? null)
          : property.valueTermId,
        baseType: holdsAgain ? (input.baseType ?? null) : property.baseType,
        reading: input.reading !== undefined ? input.reading : property.reading,
        multiplicity: input.multiplicity ?? property.multiplicity,
        identifies: input.identifies ?? property.identifies,
        required: input.required ?? property.required,
      },
      [],
      property.id,
    );
    if (property.identifies && !fields.identifies) {
      this.assertStaysIdentified(model, term, property);
    }
    const updated = await this.written(() =>
      this.prisma.glossaryProperty.update({
        where: { id: property.id },
        data: fields,
      }),
    );
    const changed = (Object.keys(fields) as (keyof typeof fields)[]).filter(
      (field) => fields[field] !== property[field],
    );
    await this.record('PROPERTY_UPDATED', updated, actor, {
      changes: Object.fromEntries(
        changed.map((field) => [
          field,
          { from: property[field], to: updated[field] },
        ]),
      ),
    });
    return this.viewOf(updated.id);
  }

  /**
   * Accepts a proposal. The first thing that identifies a word makes it a
   * business object, which is what the proposal was about.
   */
  async approve(propertyId: string, actor: string) {
    const property = await this.find(propertyId);
    if (property.status === 'APPROVED') return this.viewOf(property.id);
    const term = await this.glossary.resolveOrThrow(property.objectTermId);
    const model = await loadModel(this.prisma);
    if (term.modelKind !== 'OBJECT') {
      if (!property.identifies) {
        throw new ConflictException(
          `"${term.term}" is no business object yet. Accept the property that identifies it first.`,
        );
      }
      await assertModelKind(this.prisma, model, term.term, term, {
        modelKind: 'OBJECT',
        valueBase: null,
      });
      await this.prisma.glossaryTerm.update({
        where: { id: term.id },
        data: { modelKind: 'OBJECT', valueBase: null },
      });
      await recordGlossaryActivity(this.prisma, {
        type: 'TERM_UPDATED',
        termId: term.id,
        actor,
        payload: { modelKind: { from: term.modelKind, to: 'OBJECT' } },
      });
    }
    // What it holds may have changed since it was proposed.
    await propertyFields(
      this.prisma,
      await loadModel(this.prisma),
      term,
      { ...property, valueTerm: property.valueTermId },
      [],
      property.id,
    );
    const updated = await this.prisma.glossaryProperty.update({
      where: { id: property.id },
      data: { status: 'APPROVED', approvedBy: actor, approvedAt: new Date() },
    });
    await this.record('PROPERTY_APPROVED', updated, actor);
    return this.viewOf(updated.id);
  }

  async remove(idOrKey: string | null, propertyId: string, actor: string) {
    const property = idOrKey
      ? await this.own(idOrKey, propertyId)
      : await this.find(propertyId);
    const model = await loadModel(this.prisma);
    const term = model.terms.get(property.objectTermId);
    if (term && property.identifies) {
      this.assertStaysIdentified(model, term, property);
    }
    if (property.status !== 'DRAFT') {
      await assertPropertyCanLeave(this.prisma, property);
    }
    await this.prisma.glossaryProperty.delete({ where: { id: property.id } });
    await this.record('PROPERTY_REMOVED', property, actor);
    return { deleted: true, id: property.id };
  }

  /** An approved object keeps something that identifies it (B1). */
  private assertStaysIdentified(
    model: StoredModel,
    term: { id: string; term: string; status: GlossaryStatus },
    property: GlossaryProperty,
  ) {
    if (term.status !== 'APPROVED' || property.status !== 'APPROVED') return;
    const without: StoredModel = {
      ...model,
      properties: new Map(model.properties).set(
        term.id,
        (model.properties.get(term.id) ?? []).filter(
          (own) => own.id !== property.id,
        ),
      ),
    };
    if (isIdentified(without, term.id)) return;
    throw new ConflictException({
      message: `"${property.label}" is all that identifies "${term.term}". Mark another property first, or take the approval back.`,
      code: 'OBJECT_NOT_IDENTIFIED',
    });
  }

  private async find(propertyId: string): Promise<GlossaryProperty> {
    const property = await this.prisma.glossaryProperty.findUnique({
      where: { id: propertyId },
    });
    if (!property) {
      throw new NotFoundException(`Property ${propertyId} not found`);
    }
    return property;
  }

  private async own(idOrKey: string, propertyId: string) {
    const [term, property] = await Promise.all([
      this.glossary.resolveOrThrow(idOrKey),
      this.find(propertyId),
    ]);
    if (property.objectTermId !== term.id) {
      throw new NotFoundException(
        `Property ${propertyId} does not belong to "${term.term}"`,
      );
    }
    return property;
  }

  private async written(
    write: () => Promise<GlossaryProperty>,
  ): Promise<GlossaryProperty> {
    try {
      return await write();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('This property already exists');
      }
      throw error;
    }
  }

  private record(
    type:
      | 'PROPERTY_ADDED'
      | 'PROPERTY_UPDATED'
      | 'PROPERTY_APPROVED'
      | 'PROPERTY_REMOVED',
    property: GlossaryProperty,
    actor: string,
    payload: Prisma.InputJsonObject = {},
  ) {
    return recordGlossaryActivity(this.prisma, {
      type,
      termId: property.objectTermId,
      actor,
      payload: {
        propertyId: property.id,
        name: property.name,
        label: property.label,
        ...payload,
      },
    });
  }

  // ── Views ───────────────────────────────────────────────────────────────

  private async viewOf(propertyId: string): Promise<GlossaryPropertyDto> {
    const property = await this.find(propertyId);
    const [model, term] = await Promise.all([
      loadModel(this.prisma),
      this.glossary.resolveOrThrow(property.objectTermId),
    ]);
    return this.view(model, term.term, property);
  }

  private viewsOf(model: StoredModel, id: string, term: string) {
    return [
      ...(model.properties.get(id) ?? []).map((property) =>
        this.view(model, term, property),
      ),
      ...inheritedProperties(model, id).map(({ property, from }) =>
        this.view(model, term, property, from),
      ),
    ];
  }

  private view(
    model: StoredModel,
    object: string,
    property: GlossaryProperty,
    from?: StoredTerm,
  ): GlossaryPropertyDto {
    const value = property.valueTermId
      ? model.terms.get(property.valueTermId)
      : undefined;
    return {
      id: property.id,
      name: property.name,
      label: property.label,
      description: property.description,
      valueTerm: value ? refOf(value) : null,
      baseType: property.baseType,
      reading: property.reading,
      readsAs: readsAs(property.reading, object, value?.term ?? property.label),
      multiplicity: property.multiplicity,
      identifies: property.identifies,
      required: property.required,
      status: property.status,
      origin: property.origin,
      createdBy: property.createdBy,
      from: from ? refOf(from) : null,
      rules: rulesOf(property.extras),
    };
  }
}

const refOf = (term: StoredTerm): ModelTermRefDto => ({
  id: term.id,
  key: term.key,
  term: term.term,
  modelKind: term.modelKind,
  status: term.status,
  scheme: term.scheme,
});
