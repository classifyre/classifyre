import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { stewardFromImport } from './steward';
import { randomUUID } from 'node:crypto';
import {
  GlossaryOrigin,
  GlossaryRelationType,
  GlossaryStatus,
  GlossaryTerm,
  Prisma,
} from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../prisma.service';
import { EmbeddingQueueService } from '../embedding/embedding-queue.service';
import { embeddingContentHash } from '../embedding/embedding-text';
import { CLS_SLUG } from '../namespace/namespace.constants';
import {
  cleanLabels,
  isValidKey,
  keyBase,
  matchKeysFor,
} from './glossary-norm';
import {
  ExportTerm,
  ImportScheme,
  ImportTerm,
  ParsedGlossaryFile,
  parseGlossaryCsv,
  parseSkosJsonLd,
  toGlossaryCsv,
  toSkosJsonLd,
} from './glossary-formats';
import { serializeOssie } from '../standards/ossie';
import { OssieFileError, readOssieFile } from '../standards/ossie-read';
import {
  fromOntology,
  MAX_CONCEPTS,
  MAX_IMPORTED_PROPERTIES,
  type ParsedOntology,
} from './glossary-ossie-import';
import { loadModel, type StoredModel } from './glossary-model.store';
import { propertyFields } from './glossary-model.write';
import { inheritedProperties, kindWords } from './glossary-model';
import { GlossaryModelService } from './glossary-model.service';
import { validateRelationKinds } from './glossary-relations.service';
import { glossaryEvents } from './glossary-events';
import {
  AGENT_REFUSAL,
  changesModel,
  isKeptFromAgent,
  MCP_ACTOR,
} from './glossary-agent';
import { trimEndOf } from '../utils/trim-ends';

/** R12 limits. */
export const IMPORT_MAX_TERMS = 20_000;
export const IMPORT_MAX_BYTES = 20 * 1024 * 1024;
const REPORT_ITEM_CAP = 2_000;
const CREATE_CHUNK = 500;

export type ImportConflictPolicy = 'skip' | 'overwrite' | 'merge-labels';

export interface GlossaryImportOptions {
  dryRun: boolean;
  conflict: ImportConflictPolicy;
  /** Import everything as DRAFT (R12). */
  asDraft?: boolean;
  /** Put every term without a scheme into this scheme. */
  schemeKey?: string;
  actor?: string;
  origin?: Extract<GlossaryOrigin, 'IMPORT' | 'PACK'>;
  packKey?: string | null;
  packVersion?: string | null;
  /** Per-key resolution for conflicts (packs, SL2 §8.2). */
  resolutions?: Record<string, 'skip' | 'overwrite'>;
}

export type ImportAction =
  'create' | 'update' | 'skip' | 'conflict' | 'refused';

export interface GlossaryImportReport {
  jobId: string | null;
  status: 'DONE' | 'DRY_RUN';
  format: string;
  dryRun: boolean;
  counts: {
    create: number;
    update: number;
    skip: number;
    conflict: number;
    refused: number;
    schemesCreated: number;
    relationsCreated: number;
    relationsRefused: number;
    /** Of business objects, from Ossie files only. */
    propertiesCreated?: number;
    propertiesUpdated?: number;
    propertiesSkipped?: number;
    propertiesRefused?: number;
  };
  items: Array<{
    row: number;
    key: string;
    term: string;
    action: ImportAction;
    reason?: string;
    existingId?: string;
  }>;
  relations: Array<{ from: string; to: string; type: string; reason: string }>;
  properties?: Array<{
    /** The business object it belongs to. */
    term: string;
    label: string;
    action: ImportAction;
    reason?: string;
  }>;
  /** What a file says that is not taken over. */
  notes?: string[];
  truncated: boolean;
  /** Ids of the terms created or updated, for packs. */
  termIds: Record<string, string>;
}

type PlannedTerm = {
  item: ImportTerm;
  key: string;
  action: ImportAction;
  reason?: string;
  existing?: GlossaryTerm;
};

/** The columns of a business object or value type. */
const modelOf = (item: ImportTerm, existing?: GlossaryTerm) =>
  item.modelKind
    ? {
        modelKind: item.modelKind,
        valueBase: existing?.valueBase ?? item.valueBase ?? null,
        modelExtras: (item.modelExtras ??
          Prisma.DbNull) as Prisma.InputJsonValue,
      }
    : {};

/** The glossary as it would be, for a report without writing anything. */
function withPlanned(
  model: StoredModel,
  parsed: ParsedOntology,
  report: GlossaryImportReport,
): StoredModel {
  const terms = new Map(model.terms);
  const itemOf = new Map(report.items.map((item) => [item.row, item]));
  for (const item of parsed.terms) {
    const planned = itemOf.get(item.row);
    if (planned?.action !== 'create') continue;
    terms.set(`new:${planned.key}`, {
      id: `new:${planned.key}`,
      key: planned.key,
      previousKeys: [],
      term: item.term,
      kind: item.kind,
      modelKind: item.modelKind ?? null,
      valueBase: item.valueBase ?? null,
      status: 'DRAFT',
      definition: item.definition ?? null,
      aliases: item.aliases,
      origin: 'OPERATOR',
      sourceIri: item.sourceIri ?? null,
      modelExtras: null,
      schemeId: null,
      scheme: null,
    });
  }
  return { ...model, terms };
}

/**
 * CSV and SKOS JSON-LD import and export (SL1 R12), and the plan/apply engine
 * glossary packs reuse (SL2 §8). Imports always run a dry run first; the report
 * lists creates, updates, skips, conflicts and refused rows with reasons.
 *
 * Imports run inline with bounded batching rather than on a queue: the tables
 * are small and curated (EuroVoc, about 7,000 concepts, is the largest
 * realistic file) and a dry run is what the UI shows before anything is
 * written. The report is stored on the IMPORTED activity row, which is what
 * `GET /glossary/import/:jobId` reads back.
 */
@Injectable()
export class GlossaryImportExportService {
  private readonly logger = new Logger(GlossaryImportExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: EmbeddingQueueService,
    private readonly cls: ClsService,
    private readonly models: GlossaryModelService,
  ) {}

  parse(
    format: 'csv' | 'skos',
    content: string,
    language?: string,
  ): ParsedGlossaryFile {
    if (Buffer.byteLength(content, 'utf8') > IMPORT_MAX_BYTES) {
      throw new BadRequestException(
        `The file is larger than ${IMPORT_MAX_BYTES / 1024 / 1024} MB`,
      );
    }
    let parsed: ParsedGlossaryFile;
    try {
      parsed =
        format === 'csv'
          ? parseGlossaryCsv(content)
          : parseSkosJsonLd(content, language ?? 'en');
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
    if (parsed.terms.length > IMPORT_MAX_TERMS) {
      throw new BadRequestException(
        `The file holds ${parsed.terms.length} terms; at most ${IMPORT_MAX_TERMS} are imported at once`,
      );
    }
    return parsed;
  }

  async importFile(
    format: 'csv' | 'skos' | 'ossie',
    content: string,
    options: GlossaryImportOptions & { language?: string },
  ): Promise<GlossaryImportReport> {
    if (format === 'ossie') return this.importOntology(content, options);
    const parsed = this.parse(format, content, options.language);
    return this.apply(parsed, format, options);
  }

  /**
   * An Ossie ontology: always a draft (R8). The terms first, as for any other
   * file, then the properties, which name terms of the same file.
   */
  async importOntology(
    content: string,
    options: GlossaryImportOptions,
  ): Promise<GlossaryImportReport> {
    const parsed = this.parseOntology(content, Boolean(options.schemeKey));
    const report = await this.apply(parsed, 'ossie', {
      ...options,
      asDraft: true,
    });
    await this.applyProperties(parsed, report, options);
    return report;
  }

  private parseOntology(content: string, inScheme: boolean): ParsedOntology {
    let parsed: ParsedOntology;
    try {
      const file = readOssieFile(content);
      if (file.kind !== 'ontology') {
        throw new OssieFileError(
          'other_kind',
          'This file describes tables and metrics. Import it on the Metrics tab of a Data Product.',
        );
      }
      if (file.document.concepts.length > MAX_CONCEPTS) {
        throw new OssieFileError(
          'too_large',
          `This file has ${file.document.concepts.length} concepts; at most ${MAX_CONCEPTS} are imported at once.`,
        );
      }
      parsed = fromOntology(file.document, inScheme);
      if (parsed.properties.length > MAX_IMPORTED_PROPERTIES) {
        throw new OssieFileError(
          'too_large',
          `This file has ${parsed.properties.length} properties; at most ${MAX_IMPORTED_PROPERTIES} are imported at once.`,
        );
      }
    } catch (error) {
      if (error instanceof OssieFileError) {
        throw new BadRequestException(error.body);
      }
      throw error;
    }
    return parsed;
  }

  private async applyProperties(
    parsed: ParsedOntology,
    report: GlossaryImportReport,
    options: GlossaryImportOptions,
  ): Promise<void> {
    const merge = options.conflict === 'merge-labels';
    const itemOf = new Map(report.items.map((item) => [item.row, item]));
    const termOf = new Map(parsed.terms.map((term) => [term.row, term]));
    let model = await loadModel(this.prisma);
    if (options.dryRun) model = withPlanned(model, parsed, report);
    const byKey = new Map(
      [...model.terms.values()].map((term) => [term.key, term]),
    );
    const termAt = (row: number) => {
      const item = itemOf.get(row);
      return item && item.action !== 'refused' && item.action !== 'conflict'
        ? byKey.get(item.key)
        : undefined;
    };
    const results: NonNullable<GlossaryImportReport['properties']> = [];
    const created: Prisma.GlossaryPropertyCreateManyInput[] = [];
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    const taken = new Map<string, { name: string }[]>();
    // One after the other: the order in the file is the order on the page.
    const start = Date.now();

    for (const property of parsed.properties) {
      const say = (action: ImportAction, reason?: string) =>
        results.push({
          term: termOf.get(property.row)?.term ?? '',
          label: property.label,
          action,
          ...(reason ? { reason } : {}),
        });
      if (property.refused) {
        say('refused', property.refused);
        continue;
      }
      const object = termAt(property.row);
      if (!object) {
        say('refused', 'Its business object is not taken over');
        continue;
      }
      if (itemOf.get(property.row)?.action === 'skip') {
        say('skip');
        continue;
      }
      const value =
        property.valueRow === null ? null : termAt(property.valueRow);
      if (value === undefined) {
        say('refused', `What "${property.label}" holds is not taken over`);
        continue;
      }
      const isNamed = ({ name }: { name: string }) =>
        name.toLowerCase() === property.name;
      const own = model.properties.get(object.id)?.find(isNamed);
      const above = inheritedProperties(model, object.id).find(
        ({ property: one }) => isNamed(one),
      );
      if (above || (own && merge)) {
        say(
          'skip',
          above
            ? `"${object.term}" already has it from "${above.from.term}"`
            : undefined,
        );
        continue;
      }
      try {
        const names = taken.get(object.id) ?? [];
        const fields = await propertyFields(
          this.prisma,
          model,
          object,
          {
            ...property,
            valueTerm: value?.id ?? null,
            // An approved object keeps what identifies it.
            identifies: property.identifies || own?.identifies,
          },
          names,
          own?.id,
        );
        taken.set(object.id, [...names, { name: fields.name }]);
        const data = {
          ...fields,
          sourceIri: property.sourceIri,
          extras: (property.extras ?? Prisma.DbNull) as Prisma.InputJsonValue,
        };
        if (own) {
          updates.push(
            this.prisma.glossaryProperty.update({
              where: { id: own.id },
              data,
            }),
          );
          say('update');
        } else {
          created.push({
            ...data,
            objectTermId: object.id,
            origin: options.origin ?? 'IMPORT',
            status: 'DRAFT',
            createdBy: options.actor ?? 'operator',
            createdAt: new Date(start + created.length),
          });
          say('create');
        }
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        say('refused', error.message);
      }
    }

    const count = (action: ImportAction) =>
      results.filter((result) => result.action === action).length;
    Object.assign(report.counts, {
      propertiesCreated: count('create'),
      propertiesUpdated: count('update'),
      propertiesSkipped: count('skip'),
      propertiesRefused: count('refused'),
    });
    report.properties = results.slice(0, REPORT_ITEM_CAP);
    report.truncated ||= results.length > REPORT_ITEM_CAP;
    report.notes = parsed.notes;
    if (options.dryRun) return;
    await this.prisma.$transaction([
      this.prisma.glossaryProperty.createMany({
        data: created,
        skipDuplicates: true,
      }),
      ...updates,
      ...(report.jobId
        ? [
            this.prisma.glossaryActivity.update({
              where: { id: report.jobId },
              data: { payload: report as unknown as Prisma.InputJsonValue },
            }),
          ]
        : []),
    ]);
  }

  /** Plan, and when not a dry run, write. Shared with packs. */
  async apply(
    parsed: ParsedGlossaryFile,
    format: string,
    options: GlossaryImportOptions,
  ): Promise<GlossaryImportReport> {
    const origin = options.origin ?? 'IMPORT';
    const actor = options.actor ?? 'operator';
    const forcedScheme = options.schemeKey?.trim().toLowerCase();
    const terms = parsed.terms.map((item) => ({
      ...item,
      schemeKey: item.schemeKey ?? forcedScheme,
    }));

    // Schemes: by key.
    const schemeKeys = new Set<string>([
      ...parsed.schemes.map((scheme) => scheme.key),
      ...terms
        .map((term) => term.schemeKey)
        .filter((key): key is string => Boolean(key)),
    ]);
    const existingSchemes = await this.prisma.glossaryScheme.findMany({
      where: { key: { in: [...schemeKeys] } },
    });
    const schemeIdByKey = new Map(
      existingSchemes.map((scheme) => [scheme.key, scheme.id]),
    );
    const schemesToCreate: ImportScheme[] = [];
    for (const key of schemeKeys) {
      if (schemeIdByKey.has(key)) continue;
      if (!isValidKey(key)) continue;
      const declared = parsed.schemes.find((scheme) => scheme.key === key);
      schemesToCreate.push(declared ?? { key, name: key });
    }

    // Everything taken: current and previous keys never get reused.
    const all = await this.prisma.glossaryTerm.findMany();
    const byKey = new Map<string, GlossaryTerm>();
    const byIri = new Map<string, GlossaryTerm>();
    const byConceptName = new Map<string, GlossaryTerm>();
    const taken = new Set<string>();
    for (const term of all) {
      byKey.set(term.key, term);
      taken.add(term.key);
      for (const previous of term.previousKeys) {
        if (!byKey.has(previous)) byKey.set(previous, term);
        taken.add(previous);
      }
      if (term.sourceIri) byIri.set(term.sourceIri, term);
      if (term.kind === 'CONCEPT') {
        byConceptName.set(
          `${term.schemeId ?? ''}\u0000${term.term.toLowerCase()}`,
          term,
        );
      }
    }

    const planned: PlannedTerm[] = [];
    const fileKeys = new Set<string>();
    for (const item of terms) {
      const wantedKey = item.key && isValidKey(item.key) ? item.key : undefined;
      const schemeId = item.schemeKey
        ? (schemeIdByKey.get(item.schemeKey) ?? `new:${item.schemeKey}`)
        : '';
      const existing =
        (wantedKey ? byKey.get(wantedKey) : undefined) ??
        (item.sourceIri ? byIri.get(item.sourceIri) : undefined) ??
        (item.kind === 'CONCEPT'
          ? byConceptName.get(`${schemeId}\u0000${item.term.toLowerCase()}`)
          : undefined);
      const isOther =
        existing &&
        item.modelKind &&
        (existing.modelKind ?? null) !== item.modelKind;
      if (isOther) {
        // Never turned into something else behind the back of who uses it.
        planned.push({
          item,
          key: existing.key,
          action: 'conflict',
          reason: `"${existing.term}" is ${kindWords(existing.modelKind)} in the glossary, and ${kindWords(item.modelKind)} in the file. Change it there first, or rename one of them`,
          existing,
        });
        fileKeys.add(existing.key);
        continue;
      }
      if (existing) {
        const resolution =
          options.resolutions?.[existing.key] ?? options.conflict;
        const sameKey = wantedKey === existing.key || !wantedKey;
        if (resolution === 'skip') {
          planned.push({
            item,
            key: existing.key,
            action: sameKey ? 'skip' : 'conflict',
            reason: sameKey
              ? 'Already exists (conflict policy: skip)'
              : `A concept with this name already exists in the scheme as "${existing.key}"`,
            existing,
          });
        } else if (isKeptFromAgent(actor, existing)) {
          planned.push({
            item,
            key: existing.key,
            action: 'conflict',
            reason: AGENT_REFUSAL(existing.term),
            existing,
          });
        } else {
          planned.push({ item, key: existing.key, action: 'update', existing });
        }
        fileKeys.add(existing.key);
        continue;
      }
      let key = wantedKey;
      if (!key || taken.has(key) || fileKeys.has(key)) {
        const base = keyBase(item.term);
        key = base;
        for (let n = 2; taken.has(key) || fileKeys.has(key); n += 1) {
          key = `${base}-${n}`;
        }
      }
      fileKeys.add(key);
      planned.push({ item, key, action: 'create' });
    }

    // Duplicate concept names inside the file itself.
    const seenNames = new Set<string>();
    for (const plan of planned) {
      if (plan.action !== 'create' || plan.item.kind !== 'CONCEPT') continue;
      const id = `${plan.item.schemeKey ?? ''}\u0000${plan.item.term.toLowerCase()}`;
      if (seenNames.has(id)) {
        plan.action = 'refused';
        plan.reason =
          'The same concept name appears twice in this scheme in the file';
      }
      seenNames.add(id);
    }

    const keyToPlan = new Map(planned.map((plan) => [plan.key, plan]));
    // A file relation may name a term by the key it carries in the file even
    // when the term was matched to an existing one under another key.
    const fileKeyAlias = new Map<string, string>();
    for (const plan of planned) {
      if (plan.item.key && plan.item.key !== plan.key) {
        fileKeyAlias.set(plan.item.key, plan.key);
      }
    }
    const resolveKey = (key: string) => fileKeyAlias.get(key) ?? key;

    // Relations, validated against kinds and the BROADER/PART_OF acyclicity.
    type RelationPlan = {
      from: string;
      to: string;
      type: GlossaryRelationType;
      label: string;
    };
    const relationPlans: RelationPlan[] = [];
    for (const plan of planned) {
      if (plan.action === 'refused' || plan.action === 'conflict') continue;
      const item = plan.item;
      for (const to of item.broader) {
        relationPlans.push({
          from: plan.key,
          to: resolveKey(to),
          type: 'BROADER',
          label: '',
        });
      }
      for (const to of item.related) {
        relationPlans.push({
          from: plan.key,
          to: resolveKey(to),
          type: 'RELATED',
          label: '',
        });
      }
      for (const to of item.instanceOf) {
        relationPlans.push({
          from: plan.key,
          to: resolveKey(to),
          type: 'INSTANCE_OF',
          label: '',
        });
      }
      for (const custom of item.custom) {
        relationPlans.push({
          from: plan.key,
          to: resolveKey(custom.to),
          type: 'CUSTOM',
          label: custom.label,
        });
      }
    }
    const modelKindOf = (key: string) => {
      const plan = keyToPlan.get(key);
      return plan && !plan.existing
        ? plan.item.modelKind
        : byKey.get(key)?.modelKind;
    };
    const kindOf = (key: string): 'CONCEPT' | 'ENTITY' | null => {
      const plan = keyToPlan.get(key);
      if (plan && plan.action !== 'refused') {
        return plan.existing ? plan.existing.kind : plan.item.kind;
      }
      return byKey.get(key)?.kind ?? null;
    };
    const existingBroader = await this.prisma.glossaryRelation.findMany({
      where: { type: { in: ['BROADER', 'PART_OF'] } },
      select: { fromTermId: true, toTermId: true, type: true },
    });
    const idToKey = new Map(all.map((term) => [term.id, term.key]));
    const graph = new Map<string, Set<string>>();
    const edgeKey = (type: string, from: string) => `${type}\u0000${from}`;
    for (const relation of existingBroader) {
      const from = idToKey.get(relation.fromTermId);
      const to = idToKey.get(relation.toTermId);
      if (!from || !to) continue;
      const k = edgeKey(relation.type, from);
      graph.set(k, (graph.get(k) ?? new Set()).add(to));
    }
    const reaches = (type: string, start: string, target: string) => {
      const stack = [start];
      const seen = new Set<string>();
      let hops = 0;
      while (stack.length && hops < 100_000) {
        hops += 1;
        const node = stack.pop()!;
        if (node === target) return true;
        if (seen.has(node)) continue;
        seen.add(node);
        for (const next of graph.get(edgeKey(type, node)) ?? [])
          stack.push(next);
      }
      return false;
    };
    const relationRefusals: GlossaryImportReport['relations'] = [];
    const acceptedRelations: RelationPlan[] = [];
    const seenRelations = new Set<string>();
    for (const relation of relationPlans) {
      const fromKind = kindOf(relation.from);
      const toKind = kindOf(relation.to);
      const refuse = (reason: string) =>
        relationRefusals.push({
          from: relation.from,
          to: relation.to,
          type: relation.type,
          reason,
        });
      if (!fromKind || !toKind) {
        refuse(`Unknown term key "${!toKind ? relation.to : relation.from}"`);
        continue;
      }
      if (relation.from === relation.to) {
        refuse('A term cannot relate to itself');
        continue;
      }
      const invalid = validateRelationKinds(
        relation.type,
        { kind: fromKind, modelKind: modelKindOf(relation.from) },
        { kind: toKind, modelKind: modelKindOf(relation.to) },
        relation.label,
      );
      if (invalid) {
        refuse(invalid);
        continue;
      }
      let { from, to } = relation;
      if (relation.type === 'RELATED' && from > to) [from, to] = [to, from];
      const id = `${from}\u0000${to}\u0000${relation.type}\u0000${relation.label}`;
      if (seenRelations.has(id)) continue;
      seenRelations.add(id);
      if (relation.type === 'BROADER' || relation.type === 'PART_OF') {
        if (reaches(relation.type, to, from)) {
          refuse(`Would close a ${relation.type} cycle`);
          continue;
        }
        const k = edgeKey(relation.type, from);
        graph.set(k, (graph.get(k) ?? new Set()).add(to));
      }
      acceptedRelations.push({ ...relation, from, to });
    }

    const counts = {
      create: planned.filter((plan) => plan.action === 'create').length,
      update: planned.filter((plan) => plan.action === 'update').length,
      skip: planned.filter((plan) => plan.action === 'skip').length,
      conflict: planned.filter((plan) => plan.action === 'conflict').length,
      refused:
        planned.filter((plan) => plan.action === 'refused').length +
        parsed.refused.length,
      schemesCreated: schemesToCreate.length,
      relationsCreated: acceptedRelations.length,
      relationsRefused: relationRefusals.length,
    };
    const items: GlossaryImportReport['items'] = [
      ...parsed.refused.map((refusal) => ({
        row: refusal.row,
        key: '',
        term: '',
        action: 'refused' as const,
        reason: refusal.reason,
      })),
      ...planned.map((plan) => ({
        row: plan.item.row,
        key: plan.key,
        term: plan.item.term,
        action: plan.action,
        ...(plan.reason ? { reason: plan.reason } : {}),
        ...(plan.existing ? { existingId: plan.existing.id } : {}),
      })),
    ];
    const report: GlossaryImportReport = {
      jobId: null,
      status: options.dryRun ? 'DRY_RUN' : 'DONE',
      format,
      dryRun: options.dryRun,
      counts,
      items: items.slice(0, REPORT_ITEM_CAP),
      relations: relationRefusals.slice(0, REPORT_ITEM_CAP),
      truncated:
        items.length > REPORT_ITEM_CAP ||
        relationRefusals.length > REPORT_ITEM_CAP,
      termIds: {},
    };
    if (options.dryRun) return report;

    // ── Write ──────────────────────────────────────────────────────────────
    const status: GlossaryStatus = options.asDraft ? 'DRAFT' : 'APPROVED';
    const byAgent = actor === MCP_ACTOR;
    for (const scheme of schemesToCreate) {
      const created = await this.prisma.glossaryScheme.create({
        data: {
          key: scheme.key,
          name: scheme.name,
          description: scheme.description ?? null,
          origin,
          packKey: options.packKey ?? null,
          packVersion: options.packVersion ?? null,
          createdBy: actor,
        },
      });
      schemeIdByKey.set(created.key, created.id);
    }
    const now = new Date();
    const embedQueue: Array<{ hash: string; text: string }> = [];
    const idByKey = new Map<string, string>();
    for (const term of all) idByKey.set(term.key, term.id);

    const createRows: Prisma.GlossaryTermCreateManyInput[] = [];
    for (const plan of planned) {
      if (plan.action !== 'create') continue;
      const item = plan.item;
      const aliases = cleanLabels(item.aliases);
      const codes = cleanLabels(item.codes, { caseSensitive: true });
      const hiddenAliases = cleanLabels(item.hiddenAliases);
      const text = [
        item.term,
        ...aliases,
        ...codes,
        item.definition ?? '',
        item.notes ?? '',
      ]
        .filter(Boolean)
        .join('\n');
      const hash = embeddingContentHash(text);
      embedQueue.push({ hash, text });
      const id = randomUUID();
      idByKey.set(plan.key, id);
      // An agent's business object waits for a person, whatever the file says.
      const waits = options.asDraft || (byAgent && Boolean(item.modelKind));
      const itemStatus: GlossaryStatus = waits
        ? 'DRAFT'
        : (item.status ?? status);
      createRows.push({
        id,
        key: plan.key,
        term: item.term,
        kind: item.kind,
        aliases,
        codes,
        hiddenAliases,
        matchKeys: matchKeysFor({
          term: item.term,
          aliases,
          codes,
          hiddenAliases,
        }),
        definition: item.definition ?? null,
        ...stewardFromImport(item.steward, item.notes),
        entityType: this.entityType(item),
        schemeId: item.schemeKey
          ? (schemeIdByKey.get(item.schemeKey) ?? null)
          : null,
        status: itemStatus,
        origin: 'OPERATOR',
        approvedAt: itemStatus === 'APPROVED' ? now : null,
        approvedBy: itemStatus === 'APPROVED' ? actor : null,
        deprecatedAt: itemStatus === 'DEPRECATED' ? now : null,
        sourceIri: item.sourceIri ?? null,
        ...modelOf(item),
        packKey: options.packKey ?? null,
        embedContentHash: hash,
      });
    }
    for (let i = 0; i < createRows.length; i += CREATE_CHUNK) {
      await this.prisma.glossaryTerm.createMany({
        data: createRows.slice(i, i + CREATE_CHUNK),
      });
    }

    for (const plan of planned) {
      if (plan.action !== 'update' || !plan.existing) continue;
      const item = plan.item;
      const existing = plan.existing;
      const policy = options.resolutions?.[existing.key] ?? options.conflict;
      const merge = policy === 'merge-labels';
      const aliases = cleanLabels(
        merge ? [...existing.aliases, ...item.aliases] : item.aliases,
      );
      const codes = cleanLabels(
        merge ? [...existing.codes, ...item.codes] : item.codes,
        {
          caseSensitive: true,
        },
      );
      const hiddenAliases = cleanLabels(
        merge
          ? [...existing.hiddenAliases, ...item.hiddenAliases]
          : item.hiddenAliases,
      );
      const definition = merge
        ? (existing.definition ?? item.definition ?? null)
        : (item.definition ?? existing.definition);
      const text = [
        item.term,
        ...aliases,
        ...codes,
        definition ?? '',
        existing.notes ?? '',
      ]
        .filter(Boolean)
        .join('\n');
      const hash = embeddingContentHash(text);
      embedQueue.push({ hash, text });
      await this.prisma.glossaryTerm.update({
        where: { id: existing.id },
        data: {
          ...(merge ? {} : { term: item.term }),
          aliases,
          codes,
          hiddenAliases,
          matchKeys: matchKeysFor({
            term: merge ? existing.term : item.term,
            aliases,
            codes,
            hiddenAliases,
          }),
          definition,
          ...(merge
            ? {}
            : {
                ...(item.steward
                  ? stewardFromImport(
                      item.steward,
                      item.notes ?? existing.notes,
                    )
                  : { notes: item.notes ?? existing.notes }),
              }),
          ...(item.schemeKey && !merge
            ? {
                schemeId:
                  schemeIdByKey.get(item.schemeKey) ?? existing.schemeId,
              }
            : {}),
          sourceIri: existing.sourceIri ?? item.sourceIri ?? null,
          ...(item.modelKind && !(merge && existing.modelExtras)
            ? modelOf(item, existing)
            : {}),
          embedContentHash: hash,
        },
      });
      idByKey.set(plan.key, existing.id);
    }

    const relationRows: Prisma.GlossaryRelationCreateManyInput[] = [];
    for (const relation of acceptedRelations) {
      const fromTermId = idByKey.get(relation.from);
      const toTermId = idByKey.get(relation.to);
      if (!fromTermId || !toTermId) continue;
      let from = fromTermId;
      let to = toTermId;
      if (relation.type === 'RELATED' && from > to) [from, to] = [to, from];
      const relationStatus: GlossaryStatus =
        options.asDraft ||
        (byAgent &&
          changesModel(relation.type, {
            modelKind: modelKindOf(relation.from),
          }))
          ? 'DRAFT'
          : 'APPROVED';
      relationRows.push({
        fromTermId: from,
        toTermId: to,
        type: relation.type,
        label: relation.label,
        status: relationStatus,
        origin,
        createdBy: actor,
        ...(relationStatus === 'APPROVED'
          ? { approvedBy: actor, approvedAt: now }
          : {}),
      });
    }
    let relationsCreated = 0;
    for (let i = 0; i < relationRows.length; i += CREATE_CHUNK) {
      const result = await this.prisma.glossaryRelation.createMany({
        data: relationRows.slice(i, i + CREATE_CHUNK),
        skipDuplicates: true,
      });
      relationsCreated += result.count;
    }
    report.counts.relationsCreated = relationsCreated;

    if (embedQueue.length) {
      try {
        this.queue.enqueue(embedQueue);
      } catch (error) {
        this.logger.warn(
          `Could not enqueue glossary embeddings after import: ${String(error)}`,
        );
      }
    }

    for (const plan of planned) {
      const id = idByKey.get(plan.key);
      if (id && (plan.action === 'create' || plan.action === 'update')) {
        report.termIds[plan.key] = id;
      }
    }

    const activity = await this.prisma.glossaryActivity.create({
      data: {
        type: origin === 'PACK' ? 'PACK_INSTALLED' : 'IMPORTED',
        actor,
        payload: report as unknown as Prisma.InputJsonValue,
      },
    });
    report.jobId = activity.id;
    await this.prisma.glossaryActivity.update({
      where: { id: activity.id },
      data: { payload: report as unknown as Prisma.InputJsonValue },
    });
    if (origin !== 'PACK') {
      glossaryEvents.emit({
        type: 'glossary.imported',
        format,
        created: report.counts.create,
        updated: report.counts.update,
        skipped: report.counts.skip,
      });
    }
    return report;
  }

  private entityType(item: ImportTerm): GlossaryTerm['entityType'] {
    const allowed = [
      'PERSON',
      'ORGANIZATION',
      'LOCATION',
      'REFERENCE',
      'TERM',
      'OTHER',
    ];
    if (item.entityType && allowed.includes(item.entityType)) {
      return item.entityType as GlossaryTerm['entityType'];
    }
    return item.kind === 'ENTITY' ? 'OTHER' : 'TERM';
  }

  async importJob(jobId: string): Promise<GlossaryImportReport> {
    const row = await this.prisma.glossaryActivity.findUnique({
      where: { id: jobId },
    });
    if (!row || (row.type !== 'IMPORTED' && row.type !== 'PACK_INSTALLED')) {
      throw new NotFoundException(`Import job ${jobId} not found`);
    }
    return row.payload as unknown as GlossaryImportReport;
  }

  // ── Export ───────────────────────────────────────────────────────────────

  async exportTerms(params: {
    schemeId?: string;
    kinds?: Array<'CONCEPT' | 'ENTITY'>;
  }): Promise<{
    terms: ExportTerm[];
    schemes: Array<{ key: string; name: string; description: string | null }>;
  }> {
    const kinds = params.kinds?.length ? params.kinds : ['CONCEPT', 'ENTITY'];
    const terms = await this.prisma.glossaryTerm.findMany({
      where: {
        kind: { in: kinds as Array<'CONCEPT' | 'ENTITY'> },
        ...(params.schemeId ? { schemeId: params.schemeId } : {}),
      },
      include: { scheme: true },
      orderBy: { term: 'asc' },
    });
    const ids = terms.map((term) => term.id);
    const relations = ids.length
      ? await this.prisma.glossaryRelation.findMany({
          where: { fromTermId: { in: ids } },
          include: { to: { select: { key: true } } },
        })
      : [];
    const byFrom = new Map<string, typeof relations>();
    for (const relation of relations) {
      byFrom.set(relation.fromTermId, [
        ...(byFrom.get(relation.fromTermId) ?? []),
        relation,
      ]);
    }
    const schemes = new Map<
      string,
      { key: string; name: string; description: string | null }
    >();
    const exportTerms: ExportTerm[] = terms.map((term) => {
      if (term.scheme) {
        schemes.set(term.scheme.key, {
          key: term.scheme.key,
          name: term.scheme.name,
          description: term.scheme.description,
        });
      }
      const own = byFrom.get(term.id) ?? [];
      const of = (type: GlossaryRelationType) =>
        own
          .filter((relation) => relation.type === type)
          .map((relation) => relation.to.key);
      return {
        key: term.key,
        term: term.term,
        kind: term.kind,
        schemeKey: term.scheme?.key ?? null,
        schemeName: term.scheme?.name ?? null,
        status: term.status,
        entityType: term.entityType,
        definition: term.definition,
        aliases: term.aliases,
        codes: term.codes,
        hiddenAliases: term.hiddenAliases,
        broader: of('BROADER'),
        related: of('RELATED'),
        instanceOf: of('INSTANCE_OF'),
        custom: own
          .filter((relation) => relation.type === 'CUSTOM')
          .map((relation) => ({ to: relation.to.key, label: relation.label })),
        steward: term.steward,
        notes: term.notes,
        sourceIri: term.sourceIri,
      };
    });
    if (params.schemeId && !schemes.size) {
      const scheme = await this.prisma.glossaryScheme.findUnique({
        where: { id: params.schemeId },
      });
      if (scheme) {
        schemes.set(scheme.key, {
          key: scheme.key,
          name: scheme.name,
          description: scheme.description,
        });
      }
    }
    return { terms: exportTerms, schemes: [...schemes.values()] };
  }

  async exportFile(params: {
    format: 'csv' | 'skos' | 'ossie';
    schemeId?: string;
    kinds?: Array<'CONCEPT' | 'ENTITY'>;
    baseUrl?: string;
  }): Promise<{ fileName: string; contentType: string; body: string }> {
    if (params.format === 'ossie') return this.exportOssie(params.schemeId);
    // SKOS exports concepts only, unless entities are asked for (R12).
    const kinds =
      params.kinds?.length || params.format === 'csv'
        ? params.kinds
        : (['CONCEPT'] as Array<'CONCEPT' | 'ENTITY'>);
    const { terms, schemes } = await this.exportTerms({
      schemeId: params.schemeId,
      kinds,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    if (params.format === 'csv') {
      return {
        fileName: `glossary-${stamp}.csv`,
        contentType: 'text/csv; charset=utf-8',
        body: toGlossaryCsv(terms),
      };
    }
    const slug = this.cls.get(CLS_SLUG) ?? 'workspace';
    const host = trimEndOf(
      params.baseUrl ??
        process.env.CLASSIFYRE_PUBLIC_URL ??
        'https://classifyre.local',
      /\//,
    );
    return {
      fileName: `glossary-${stamp}.jsonld`,
      contentType: 'application/ld+json; charset=utf-8',
      body: JSON.stringify(
        toSkosJsonLd({ baseIri: `${host}/${slug}`, schemes, terms }),
        null,
        2,
      ),
    };
  }

  /** Business objects only: approved, and never the entities (04 §3). */
  private async exportOssie(schemeId?: string) {
    const { document } = await this.models.ontology(schemeId);
    if (!document) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'NO_BUSINESS_OBJECTS',
        message:
          'There is no approved business object or value type here to export.',
      });
    }
    return {
      fileName: `${document.name}.ontology.yaml`,
      contentType: 'application/yaml; charset=utf-8',
      body: serializeOssie('ontology', document),
    };
  }
}
