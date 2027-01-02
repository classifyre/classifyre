import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type CustomDetector } from '@prisma/client';
import {
  isFreeTextTag,
  tagAssigner,
  tagPlaces,
  tagReportsFinding,
  type TagDefinition,
  type TagPlace,
} from '@workspace/schemas/tag-values';
import { readsInClear } from '../data-query/clear-scope';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { DataProductsService } from '../data-products/data-products.service';
import { FindingContentService } from '../finding-content/finding-content.service';
import { columnsOf } from '../governance/governance-columns.service';
import { GovernanceService } from '../governance/governance.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import {
  dataProductResource,
  governanceResources,
} from '../identity/audit-resources';
import {
  AuditTrailService,
  channelOfRef,
} from '../identity/audit-trail.service';
import type { Capability } from '../identity/capabilities';
import { PrismaService } from '../prisma.service';
import { tagChecker } from './tag-check';
import { isTag } from './tag-definition';
import { TagFindingsService } from './tag-findings.service';
import {
  targetColumns,
  targetKey,
  targetOf,
  type TagTarget,
} from './tag-target';
import type {
  TagListItemDto,
  TagOnDto,
  TagSaidDto,
  TagsOnDto,
  TagSummaryDto,
} from './tags.dto';

/** A place as a person sees it: its name, and what the activity files it under. */
interface Place {
  target: TagTarget;
  name: string;
  entityType: 'asset' | 'data-product';
  entityId: string;
  resources: string[];
  /** The assets it is about, for who may change it and who reads free text. */
  assets: { id: string; sourceId: string }[];
}

const WITH_SOURCE = {
  assertedBy: { select: { id: true, name: true } },
} satisfies Prisma.TagAssignmentInclude;
type Row = Prisma.TagAssignmentGetPayload<{ include: typeof WITH_SOURCE }>;

const PERSON = 'PERSON';

/**
 * The values of tags (docs/prd/tags/01-model-and-guard.md): reading them, and
 * what people set. What scans say is written by ScanTagsService. Which of
 * several rows counts is decided by the trigger of the table, never here.
 */
@Injectable()
export class TagAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly governance: GovernanceService,
    private readonly products: DataProductsService,
    private readonly catalog: QueryCatalogService,
    private readonly findingContent: FindingContentService,
    private readonly actors: ActorContextService,
    private readonly directory: ActorDirectoryService,
    private readonly audit: AuditTrailService,
    private readonly findings: TagFindingsService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
  ) {}

  // ── Reading ───────────────────────────────────────────────────────────────

  async list(): Promise<TagListItemDto[]> {
    const [tags, counts] = await Promise.all([
      this.prisma.customDetector.findMany({
        where: { pipelineSchema: { path: ['type'], equals: 'TAG' } },
        orderBy: [{ name: 'asc' }, { key: 'asc' }],
      }),
      this.prisma.tagAssignment.groupBy({
        by: ['tagId', 'targetType'],
        where: { effective: true, state: 'SET' },
        _count: true,
      }),
    ]);
    const uses = new Map(
      tags.map((tag) => [
        tag.id,
        { total: 0, asset: 0, column: 0, data_product: 0, link: 0 },
      ]),
    );
    for (const row of counts) {
      const tag = uses.get(row.tagId);
      if (!tag) continue;
      tag[row.targetType.toLowerCase() as TagPlace] = row._count;
      tag.total += row._count;
    }
    return tags.map((tag) => ({ ...summary(tag), uses: uses.get(tag.id)! }));
  }

  /** All tags on one place; for an asset also those of its columns. */
  async on(target: TagTarget): Promise<TagsOnDto> {
    const place = await this.place(target);
    const rows = await this.prisma.tagAssignment.findMany({
      where:
        target.type === 'asset'
          ? { assetId: target.assetId }
          : { targetKey: targetKey(target) },
      include: { ...WITH_SOURCE, tag: true },
    });
    const [mayTag, mayGovern, readsFreeText] = await Promise.all([
      this.may(place, 'taggers'),
      this.may(place, 'stewards'),
      this.readsFreeText(place),
    ]);
    const names = await this.names(rows);

    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = `${row.tagId} ${row.targetKey}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const sourceId = place.assets[0]?.sourceId;
    const items: TagOnDto[] = [];
    for (const group of groups.values()) {
      const said = group.sort(
        (a, b) =>
          Number(b.effective) - Number(a.effective) ||
          rank(a, sourceId) - rank(b, sourceId) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      );
      // Only what a person removed, and nobody says any more: nothing to show.
      if (said.every((row) => row.state !== 'SET')) continue;
      const tag = said[0].tag;
      const definition = tagOf(tag);
      const show = (row: Row) =>
        this.said(row, names, isFreeTextTag(definition) && !readsFreeText);
      items.push({
        tag: summary(tag),
        target: targetOf(said[0]),
        counts: show(said[0]),
        others: said.slice(1).map(show),
        mayChange: tagAssigner(definition) === 'stewards' ? mayGovern : mayTag,
      });
    }
    items.sort(
      (a, b) =>
        (a.target.column ?? '').localeCompare(b.target.column ?? '') ||
        a.tag.name.localeCompare(b.tag.name),
    );
    return { items, mayTag, mayGovern };
  }

  // ── A person changes one place ────────────────────────────────────────────

  async set(
    tagId: string,
    target: TagTarget,
    raw: unknown,
    seenUpdatedAt?: string | null,
  ): Promise<TagOnDto> {
    const tag = await this.tag(tagId);
    const definition = tagOf(tag);
    if (!tag.isActive)
      throw new BadRequestException(
        `${tag.name} is switched off. Its values stay, and no new ones can be set.`,
      );
    if (!tagPlaces(definition).includes(target.type))
      throw new BadRequestException(
        `${tag.name} cannot be set here. It is for: ${tagPlaces(definition).join(', ')}.`,
      );
    const place = await this.place(target, { mustExist: true });
    await this.assertMay(place, definition);
    const checked = tagChecker(definition).check(raw);
    if (!checked.ok)
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'TAG_VALUE',
        message: checked.message,
      });

    const before = await this.byPerson(tagId, target);
    this.assertSeen(before, seenUpdatedAt);
    const same =
      before?.state === 'SET' &&
      before.valid &&
      JSON.stringify(before.value) === JSON.stringify(checked.value);
    if (!same) {
      await this.write(tagId, target, before, {
        state: 'SET',
        value: checked.value as Prisma.InputJsonValue,
        valueKeys: checked.keys,
        valid: true,
      });
      this.record('tag.set', tag, place, before?.value, checked.value);
    }
    return this.one(tagId, target);
  }

  /**
   * Takes a tag away here. If a scan or a rule says it too, the removal itself
   * is kept, so that the next scan does not bring it back (T10).
   */
  async remove(tagId: string, target: TagTarget): Promise<void> {
    const tag = await this.tag(tagId);
    const place = await this.place(target);
    await this.assertMay(place, tagOf(tag));
    const rows = await this.rows(tagId, target);
    const counts = rows.find((row) => row.effective);
    if (!counts || counts.state === 'REJECTED') return;
    const before = rows.find((row) => row.origin === PERSON);
    if (rows.some((row) => row.origin !== PERSON))
      await this.write(tagId, target, before, {
        state: 'REJECTED',
        value: Prisma.DbNull,
        valueKeys: [],
        valid: true,
      });
    else await this.prisma.tagAssignment.delete({ where: { id: before!.id } });
    if (target.type === 'asset')
      await this.findings.removed(tagId, target.assetId);
    this.record('tag.removed', tag, place, counts.value, null);
  }

  /** Takes back what a person set or removed here: what a scan says counts again. */
  async allowScan(tagId: string, target: TagTarget): Promise<void> {
    const tag = await this.tag(tagId);
    const place = await this.place(target);
    await this.assertMay(place, tagOf(tag));
    const rows = await this.rows(tagId, target);
    const before = rows.find((row) => row.origin === PERSON);
    if (!before) return;
    if (rows.length === 1)
      throw new BadRequestException(
        'No scan says anything here. Remove the tag instead.',
      );
    await this.prisma.tagAssignment.delete({ where: { id: before.id } });
    if (target.type === 'asset')
      await this.findings.allowed(tagId, target.assetId);
    const now = await this.rows(tagId, target);
    this.record(
      'tag.scan_allowed',
      tag,
      place,
      before.value,
      now.find((row) => row.effective)?.value,
    );
  }

  private async write(
    tagId: string,
    target: TagTarget,
    before: Row | undefined,
    data: Pick<
      Prisma.TagAssignmentUncheckedCreateInput,
      'state' | 'value' | 'valueKeys' | 'valid'
    >,
  ): Promise<void> {
    const now = new Date();
    const by = { setBy: this.actors.current().ref, updatedAt: now };
    if (before) {
      const { count } = await this.prisma.tagAssignment.updateMany({
        // Only what was read: somebody else may have been faster.
        where: { id: before.id, updatedAt: before.updatedAt },
        data: { ...data, ...by },
      });
      if (count) return;
    } else {
      try {
        await this.prisma.tagAssignment.create({
          data: {
            tagId,
            ...targetColumns(target),
            origin: PERSON,
            createdAt: now,
            ...data,
            ...by,
          },
        });
        return;
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
      }
    }
    throw changedMeanwhile();
  }

  private assertSeen(
    row: Row | undefined,
    seen: string | null | undefined,
  ): void {
    if (seen === undefined) return;
    const now = row?.updatedAt.toISOString() ?? null;
    if (now !== (seen === null ? null : new Date(seen).toISOString()))
      throw changedMeanwhile();
  }

  // ── Who may ───────────────────────────────────────────────────────────────

  private async may(
    place: Place,
    who: 'taggers' | 'stewards',
  ): Promise<boolean> {
    if (place.target.type === 'data_product') {
      const person = this.governance.person();
      const product = await this.prisma.dataProduct.findUnique({
        where: { id: place.target.dataProductId },
        select: {
          ownerUserRef: true,
          stewardUserRefs: true,
          owningGroupId: true,
        },
      });
      if (!person || !product) return false;
      return this.products.mayEditProduct(product, {
        ...person,
        groupIds: [...person.groupIds],
      });
    }
    if (who === 'taggers' && (await this.can('asset.tag'))) return true;
    if (await this.can('asset.govern')) return true;
    // For a link, one of its two assets is enough.
    for (const asset of place.assets) {
      const scope = { scopeType: 'ASSET' as const, scopeId: asset.id };
      if ((await this.governance.mayGovernScope(scope)).allowed) return true;
    }
    return false;
  }

  private async assertMay(place: Place, tag: TagDefinition): Promise<void> {
    const who = tagAssigner(tag);
    if (await this.may(place, who)) return;
    const product = place.target.type === 'data_product';
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'CAPABILITY_REQUIRED',
      capability: product
        ? 'data_product.manage'
        : who === 'stewards'
          ? 'asset.govern'
          : 'asset.tag',
      message: product
        ? 'Only people who may edit this Data Product can set its tags.'
        : who === 'stewards'
          ? 'Only its owners and stewards, and people with asset.govern, can set this tag.'
          : 'Setting tags needs asset.tag, or being owner or steward here.',
    });
  }

  private async can(capability: Capability): Promise<boolean> {
    return (await this.policy.check(this.actors.current(), capability)).allow;
  }

  /** Values of tags without a kind stay as hidden as the findings they were. */
  private async readsFreeText(place: Place): Promise<boolean> {
    if (await this.findingContent.readsAll()) return true;
    if (!place.assets.length) return false;
    const scope = await this.catalog.clearScope();
    return place.assets.every((asset) =>
      readsInClear(scope, { sourceId: asset.sourceId, assetId: asset.id }),
    );
  }

  // ── Looking things up ─────────────────────────────────────────────────────

  private async tag(id: string): Promise<CustomDetector> {
    const tag = await this.prisma.customDetector.findUnique({ where: { id } });
    if (!tag || !isTag(tag.pipelineSchema))
      throw new NotFoundException('There is no such tag.');
    return tag;
  }

  /**
   * `mustExist`: a column or a link may have gone with the last scan. Its tags
   * wait and can be taken away, but no new one can be set.
   */
  private async place(
    target: TagTarget,
    { mustExist = false } = {},
  ): Promise<Place> {
    if (target.type === 'data_product') {
      const product = (await this.can('data_product.view'))
        ? await this.prisma.dataProduct.findUnique({
            where: { id: target.dataProductId },
            select: { id: true, name: true },
          })
        : null;
      if (!product)
        throw new NotFoundException('There is no such Data Product.');
      return {
        target,
        name: product.name,
        entityType: 'data-product',
        entityId: product.id,
        resources: [dataProductResource(product.id)],
        assets: [],
      };
    }
    const ids =
      target.type === 'link' ? [target.fromId, target.toId] : [target.assetId];
    const found = await this.prisma.asset.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        sourceId: true,
        ...(target.type === 'column' ? { metadata: true } : {}),
      },
    });
    const assets = ids.map((id) => found.find((asset) => asset.id === id));
    if (!assets.every((asset) => asset !== undefined))
      throw new NotFoundException('There is no such asset.');
    if (mustExist && target.type === 'column') {
      const metadata = (assets[0] as { metadata?: unknown }).metadata;
      if (!columnsOf(metadata).some((column) => column.name === target.column))
        throw new NotFoundException(
          `${assets[0].name} has no column ${target.column}.`,
        );
    }
    if (mustExist && target.type === 'link') {
      const link = await this.prisma.edge.count({
        where: {
          fromType: 'asset',
          fromId: target.fromId,
          toType: 'asset',
          toId: target.toId,
          relationType: target.relation,
        },
      });
      if (!link) throw new NotFoundException('There is no such link.');
    }
    return {
      target,
      name:
        target.type === 'column'
          ? `${assets[0].name}.${target.column}`
          : assets.map((asset) => asset.name).join(' → '),
      entityType: 'asset',
      entityId: assets[0].id,
      resources: [
        ...new Set(
          assets.flatMap((asset) =>
            governanceResources({
              assetId: asset.id,
              sourceId: asset.sourceId,
            }),
          ),
        ),
      ],
      assets: assets.map(({ id, sourceId }) => ({ id, sourceId })),
    };
  }

  private rows(tagId: string, target: TagTarget): Promise<Row[]> {
    return this.prisma.tagAssignment.findMany({
      where: { tagId, targetKey: targetKey(target) },
      include: WITH_SOURCE,
    });
  }

  private async byPerson(
    tagId: string,
    target: TagTarget,
  ): Promise<Row | undefined> {
    const rows = await this.rows(tagId, target);
    return rows.find((row) => row.origin === PERSON);
  }

  private async one(tagId: string, target: TagTarget): Promise<TagOnDto> {
    const { items } = await this.on(target);
    const key = targetKey(target);
    return items.find(
      (item) =>
        item.tag.id === tagId && targetKey(item.target as TagTarget) === key,
    )!;
  }

  private async names(rows: Row[]): Promise<Map<string, string>> {
    const refs = rows.flatMap((row) => (row.setBy ? [row.setBy] : []));
    if (!refs.length) return new Map();
    const people = await this.directory.resolve(refs);
    return new Map(people.map((person) => [person.ref, person.displayName]));
  }

  private said(
    row: Row,
    names: Map<string, string>,
    hide: boolean,
  ): TagSaidDto {
    const removed = row.state === 'REJECTED';
    return {
      origin: row.origin.toLowerCase() as TagSaidDto['origin'],
      removed,
      value: removed || hide ? null : row.value,
      hidden: hide && !removed,
      valid: row.valid,
      by: row.setBy
        ? { ref: row.setBy, name: names.get(row.setBy) ?? row.setBy }
        : null,
      source: row.assertedBy,
      updatedAt: row.updatedAt,
    };
  }

  /** Who did what, for the activity. Free text is never written there. */
  private record(
    operation: string,
    tag: CustomDetector,
    place: Place,
    from: unknown,
    to: unknown,
  ): void {
    const actor = this.actors.current();
    const definition = tagOf(tag);
    const text = (value: unknown) =>
      isFreeTextTag(definition) ? null : valueText(definition, value);
    void this.audit.record({
      actor,
      channel: channelOfRef(actor.ref),
      capability:
        place.target.type === 'data_product'
          ? 'data_product.publish'
          : tagAssigner(definition) === 'stewards'
            ? 'asset.govern'
            : 'asset.tag',
      operation,
      entityType: place.entityType,
      entityId: place.entityId,
      entityName: place.name,
      resources: place.resources,
      fields: ['tags'],
      changes: [{ field: tag.name, from: text(from), to: text(to) }],
    });
  }
}

// ── Small things ────────────────────────────────────────────────────────────

const tagOf = (tag: { pipelineSchema: Prisma.JsonValue }) =>
  tag.pipelineSchema as unknown as TagDefinition;

function summary(tag: CustomDetector): TagSummaryDto {
  const definition = tagOf(tag);
  return {
    id: tag.id,
    key: tag.key,
    name: tag.name,
    description: tag.description,
    isActive: tag.isActive,
    value: (definition.value ?? null) as Record<string, unknown> | null,
    appliesTo: [...tagPlaces(definition)],
    assignableBy: tagAssigner(definition),
    reportsFinding: tagReportsFinding(definition),
    level: tag.columnClassification,
  };
}

/** Only for the order in which others are shown; the trigger decides who counts. */
function rank(row: Row, sourceId: string | undefined): number {
  if (row.origin === PERSON) return 0;
  if (row.origin === 'RULE') return 3;
  return row.assertedBySourceId === sourceId ? 1 : 2;
}

function valueText(tag: TagDefinition, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (tag.value?.kind === 'choice') {
    const labels = new Map(tag.value.options?.map((o) => [o.key, o.label]));
    return (Array.isArray(value) ? value : [value])
      .map((key) => labels.get(key as string) ?? String(key))
      .join(', ');
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function changedMeanwhile(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code: 'TAG_CHANGED',
    message: 'Somebody changed this tag here in the meantime. Look again.',
  });
}
