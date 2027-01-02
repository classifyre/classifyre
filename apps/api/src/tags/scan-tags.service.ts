import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  expectedTagValue,
  fitsTagSize,
  isFreeTextTag,
  tagAssigner,
  tagPlaces,
  tagReportsFinding,
  type TagDefinition,
  type TagPlace,
} from '@workspace/schemas/tag-values';
import { PrismaService } from '../prisma.service';
import { tagChecker, type TagChecker } from './tag-check';
import { shownValue, suggestedKey, type TagProblems } from './tag-problems';
import { targetColumns, targetKey, type TagTarget } from './tag-target';

/** One tag as a notebook said it. Nothing in it is trusted to have its type. */
export interface ScanTag {
  key: string;
  value: unknown;
  column?: string | null;
  /** `value` is a list of values written one by one under the same key. */
  several?: boolean;
  /** The value as Python writes it, for a tag that takes any text. */
  text?: string;
}

export interface ScanTagsOnAsset {
  id: string;
  name: string;
  /** Names of its columns. Empty: not known, so a column is not checked. */
  columns: readonly string[];
  said: readonly ScanTag[];
  /** What is not in `said` was withdrawn. */
  complete: boolean;
}

/** The notebook that speaks: its source, and the scan it runs in. */
export interface ScanRun {
  sourceId: string;
  runnerId: string;
}

export interface ScanTagDefinition {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
  definition: TagDefinition & { label?: string; severity?: string };
}

interface Row {
  tag_id: string;
  target_type: string;
  asset_id: string;
  column_name: string | null;
  value: unknown;
  value_keys: string[];
}

/** What a scan changes, worked out before anything is locked. */
export interface ScanTagChanges {
  /** What passed the check, in the order it was said. */
  accepted: {
    tag: ScanTagDefinition;
    said: ScanTag;
    assetId: string;
    value: unknown;
    /** Whether it also creates a finding: the tag wants one, and nobody removed it. */
    reports: boolean;
  }[];
  /** Whether a finding of this tag has to go: a person removed the tag from the
   * asset, or its value was refused here although the CLI let it through. */
  dropsFinding(assetId: string, key: unknown): boolean;
  upserts: Row[];
  deletes: { id: string; tagId: string }[];
}

type Db = Prisma.TransactionClient;

const PLACES: Record<TagPlace, string> = {
  asset: 'assets',
  column: 'columns',
  data_product: 'Data Products',
  link: 'links',
};
const CHECKERS_KEPT = 500;

/**
 * Tags said by scans (docs/prd/tags/01-model-and-guard.md §6). Writes only rows
 * of origin SCAN, and only those of the source that speaks; what people set is
 * the business of TagAssignmentsService. Wrong values are skipped and counted,
 * never thrown: a tag does not fail a scan.
 */
@Injectable()
export class ScanTagsService {
  private readonly checkers = new Map<
    string,
    { from: string; checker: TagChecker }
  >();

  constructor(private readonly prisma: PrismaService) {}

  /** Checks what was said against the tags as they are now. Writes nothing. */
  async check(
    db: Db,
    run: ScanRun,
    assets: readonly ScanTagsOnAsset[],
    problems: TagProblems,
    { otherSources = false }: { otherSources?: boolean } = {},
  ): Promise<ScanTagChanges> {
    const changes: ScanTagChanges = {
      accepted: [],
      dropsFinding: () => false,
      upserts: [],
      deletes: [],
    };
    if (!assets.length) return changes;
    const tags = await this.tags(db);
    const rows = await db.tagAssignment.findMany({
      where: {
        assetId: { in: assets.map((asset) => asset.id) },
        OR: [
          { origin: 'PERSON' },
          { origin: 'SCAN', assertedBySourceId: run.sourceId },
        ],
      },
      select: {
        id: true,
        tagId: true,
        targetKey: true,
        assetId: true,
        origin: true,
        state: true,
        value: true,
        valid: true,
        assertedByRunnerId: true,
      },
    });
    const at = (tagId: string, key: string) => `${tagId} ${key}`;
    const byPerson = new Map<string, (typeof rows)[number]>();
    const byScan = new Map<string, (typeof rows)[number]>();
    for (const row of rows)
      (row.origin === 'PERSON' ? byPerson : byScan).set(
        at(row.tagId, row.targetKey!),
        row,
      );
    const upserts = new Map<string, Row>();
    const said = new Set<string>();
    const spoken = new Set(assets.map((asset) => asset.id));
    changes.dropsFinding = (assetId, key) => {
      const tag = typeof key === 'string' ? tags.get(key) : undefined;
      if (!tag || !spoken.has(assetId)) return false;
      const place = at(tag.id, targetKey({ type: 'asset', assetId }));
      return byPerson.get(place)?.state === 'REJECTED' || !said.has(place);
    };
    for (const asset of assets) {
      for (const item of asset.said) {
        const checked = this.one(tags, asset, item, problems);
        if (!checked) continue;
        const { tag, target, value, keys } = checked;
        const place = at(tag.id, targetKey(target));
        said.add(place);

        const person = byPerson.get(place);
        if (person?.state === 'REJECTED')
          problems.add({
            reason: 'person_removed',
            tag: tag.key,
            names: [asset.name],
          });
        else if (person && !same(person.value, value))
          problems.add({
            reason: 'person_set',
            tag: tag.key,
            names: [asset.name],
          });
        changes.accepted.push({
          tag,
          said: item,
          assetId: asset.id,
          value,
          reports:
            target.type === 'asset' &&
            tagReportsFinding(tag.definition) &&
            person?.state !== 'REJECTED',
        });

        const before = byScan.get(place);
        const unchanged = before?.valid && same(before.value, value);
        // On other sources' assets every row is stamped with its scan, because
        // finish() takes away what the latest one did not say.
        if (
          unchanged &&
          (!otherSources || before?.assertedByRunnerId === run.runnerId)
        )
          continue;
        const columns = targetColumns(target);
        upserts.set(place, {
          tag_id: tag.id,
          target_type: columns.targetType,
          asset_id: asset.id,
          column_name: columns.columnName,
          value,
          value_keys: keys,
        });
      }
    }
    changes.upserts = [...upserts.values()];

    const complete = new Set(
      assets.filter((asset) => asset.complete).map((asset) => asset.id),
    );
    // Nobody can say a tag that is switched off, so silence means nothing.
    const off = new Set(
      [...tags.values()].filter((tag) => !tag.isActive).map((tag) => tag.id),
    );
    changes.deletes = [...byScan.entries()]
      .filter(
        ([place, row]) =>
          complete.has(row.assetId!) && !off.has(row.tagId) && !said.has(place),
      )
      .map(([, row]) => ({ id: row.id, tagId: row.tagId }));
    return changes;
  }

  /** Writes what {@link check} found. The last step of a transaction: it locks. */
  async write(db: Db, run: ScanRun, changes: ScanTagChanges): Promise<void> {
    const { upserts, deletes } = changes;
    if (!upserts.length && !deletes.length) return;
    await this.lock(db, [
      ...upserts.map((row) => row.tag_id),
      ...deletes.map((row) => row.tagId),
    ]);
    if (deletes.length)
      await db.tagAssignment.deleteMany({
        where: { id: { in: deletes.map((row) => row.id) } },
      });
    if (!upserts.length) return;
    // Joined with what it points to, and held: a tag or an asset deleted in
    // this moment is left out, where a foreign key would fail the scan.
    await db.$executeRaw`
      WITH said AS (
        SELECT n.*
          FROM jsonb_to_recordset(${JSON.stringify(upserts)}::jsonb)
               AS n(tag_id text, target_type text, asset_id text,
                    column_name text, value jsonb, value_keys text[])
          JOIN custom_detectors d ON d.id = n.tag_id
          JOIN assets a ON a.id = n.asset_id
           FOR KEY SHARE OF d, a
      )
      INSERT INTO tag_assignments AS t
        (tag_id, target_type, asset_id, column_name, origin,
         asserted_by_source_id, asserted_by_runner_id, value, value_keys,
         created_at, updated_at)
      SELECT tag_id, target_type, asset_id, column_name, 'SCAN',
             ${run.sourceId}, ${run.runnerId}, value, value_keys, now(), now()
        FROM said
      ON CONFLICT (tag_id, target_key, origin, asserted_by_source_id) DO UPDATE
         SET value = EXCLUDED.value,
             value_keys = EXCLUDED.value_keys,
             valid = true,
             asserted_by_runner_id = EXCLUDED.asserted_by_runner_id,
             updated_at = CASE WHEN t.value IS DISTINCT FROM EXCLUDED.value
                               THEN EXCLUDED.updated_at ELSE t.updated_at END`;
  }

  /**
   * The notebook is through: what this source said about other sources' assets
   * in an earlier scan, and did not say in this one, is taken back.
   */
  async withdraw(run: ScanRun): Promise<number> {
    return this.prisma.$transaction(async (db) => {
      const gone = await db.$queryRaw<{ id: string; tagId: string }[]>`
        SELECT t.id, t.tag_id AS "tagId"
          FROM tag_assignments t
          JOIN assets a ON a.id = t.asset_id AND a.source_id <> ${run.sourceId}
          JOIN custom_detectors d ON d.id = t.tag_id AND d.is_active
         WHERE t.origin = 'SCAN' AND t.asserted_by_source_id = ${run.sourceId}
           AND t.asserted_by_runner_id IS DISTINCT FROM ${run.runnerId}`;
      if (!gone.length) return 0;
      await this.lock(
        db,
        gone.map((row) => row.tagId),
      );
      return db.$executeRaw`
        DELETE FROM tag_assignments
         WHERE id = ANY(${gone.map((row) => row.id)})
           AND asserted_by_runner_id IS DISTINCT FROM ${run.runnerId}`;
    });
  }

  private one(
    tags: Map<string, ScanTagDefinition>,
    asset: ScanTagsOnAsset,
    said: ScanTag,
    problems: TagProblems,
  ) {
    const { key } = said;
    const column = said.column ?? null;
    const names = [asset.name];
    const tag = tags.get(key);
    if (!tag?.isActive) {
      const active = [...tags.values()].filter((known) => known.isActive);
      const hint = tag
        ? undefined
        : suggestedKey(
            key,
            active.map((known) => known.key),
          );
      problems.add({ reason: tag ? 'off' : 'unknown', tag: key, names, hint });
      return null;
    }
    const { definition } = tag;
    // "Not this one" is an answer, not a mistake.
    if (definition.value?.kind === 'label' && said.value === false) return null;
    const places = tagPlaces(definition);
    if (!places.includes(column === null ? 'asset' : 'column')) {
      const needs = places.map((place) => PLACES[place]).join(' and ');
      problems.add({ reason: 'place', tag: key, names, needs });
      return null;
    }
    if (tagAssigner(definition) === 'stewards') {
      problems.add({ reason: 'stewards', tag: key, names });
      return null;
    }
    if (
      column !== null &&
      asset.columns.length &&
      !asset.columns.includes(column)
    ) {
      const got = [shownValue(column)];
      problems.add({ reason: 'column', tag: key, names, got });
      return null;
    }
    const value = oneValue(definition, said, () =>
      problems.add({ reason: 'several', tag: key, names }),
    );
    if (!fitsTagSize(value)) {
      problems.add({ reason: 'size', tag: key, names });
      return null;
    }
    const checked = this.checker(tag).check(value);
    if (!checked.ok) {
      problems.add({
        reason: 'value',
        tag: key,
        names,
        needs: expectedTagValue(definition),
        // Free text may be personal data, so a warning never repeats it.
        ...(isFreeTextTag(definition) ? {} : { got: [shownValue(value)] }),
      });
      return null;
    }
    const target: TagTarget =
      column === null
        ? { type: 'asset', assetId: asset.id }
        : { type: 'column', assetId: asset.id, column };
    return { tag, target, value: checked.value, keys: checked.keys };
  }

  private async tags(db: Db): Promise<Map<string, ScanTagDefinition>> {
    const tags = await db.customDetector.findMany({
      where: { pipelineSchema: { path: ['type'], equals: 'TAG' } },
      select: {
        id: true,
        key: true,
        name: true,
        isActive: true,
        pipelineSchema: true,
      },
    });
    return new Map(
      tags.map(({ pipelineSchema, ...tag }) => [
        tag.key,
        {
          ...tag,
          definition:
            pipelineSchema as unknown as ScanTagDefinition['definition'],
        },
      ]),
    );
  }

  /** Compiling a check costs far more than running it, so it is kept. */
  private checker(tag: ScanTagDefinition): TagChecker {
    const from = JSON.stringify(tag.definition);
    const known = this.checkers.get(tag.id);
    if (known?.from === from) return known.checker;
    if (this.checkers.size >= CHECKERS_KEPT) this.checkers.clear();
    const checker = tagChecker(tag.definition, { forNotebook: true });
    this.checkers.set(tag.id, { from, checker });
    return checker;
  }

  /**
   * The locks the trigger of the table takes, all at once and in its order.
   * Taken one statement after another, two scans could wait for each other.
   */
  private async lock(db: Db, tagIds: readonly string[]): Promise<void> {
    await db.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(current_schema() || ':tag:' || t.id, 0))
        FROM (SELECT DISTINCT unnest(${[...new Set(tagIds)]}::text[]) AS id ORDER BY 1) t`;
  }
}

/** The one value to check, where a notebook may have written several. */
function oneValue(
  tag: TagDefinition,
  said: ScanTag,
  tooMany: () => void,
): unknown {
  const values =
    said.several && Array.isArray(said.value)
      ? (said.value as unknown[])
      : [said.value];
  if (isFreeTextTag(tag))
    return (said.text ?? values.map(plainText).join(', ')).trim();
  if (values.length === 1) return values[0];
  if (tag.value?.kind === 'choice' && tag.value.multiple)
    return [...new Set(values.flat())];
  tooMany();
  return values[0];
}

const plainText = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value);

/** Equal as JSON. PostgreSQL keeps the keys of an object in its own order. */
function same(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );
}
