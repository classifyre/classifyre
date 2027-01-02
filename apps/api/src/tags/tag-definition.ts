import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  compileTagValue,
  expectedTagValue,
  isFreeTextTag,
  storedTagValue,
  tagPlaces,
  type TagDefinition,
  type TagPlace,
  type TagValueDefinition,
} from '@workspace/schemas/tag-values';
import { tagChecker, tagProblems } from './tag-check';
import { TARGET_TYPES } from './tag-target';

/**
 * Creating and changing a tag (docs/prd/tags/01-model-and-guard.md §3). A tag
 * is a custom detector of type TAG, so CustomDetectorsService calls these.
 */
export const TAG_PIPELINE_TYPE = 'TAG';

export function isTag(pipelineSchema: unknown): boolean {
  return (
    (pipelineSchema as { type?: unknown } | null)?.type === TAG_PIPELINE_TYPE
  );
}

/** Refuses a definition that cannot work, naming the fields. */
export function validateTagSchema(schema: Record<string, unknown>): void {
  if (schema.runtime_check !== undefined && schema.runtime_check !== null)
    throw new BadRequestException(
      'runtime_check is added by the server when a scan starts and must not be sent.',
    );
  const problems = tagProblems(schema);
  if (problems.length)
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'TAG_DEFINITION',
      message: problems[0].message,
      problems,
    });
}

/** The definition as a scan gets it: with the finished check of its values. */
export function runtimeTagSchema(
  schema: Record<string, unknown>,
): Record<string, unknown> {
  const tag = schema as TagDefinition;
  return {
    ...schema,
    runtime_check: {
      json_schema: compileTagValue(tag, { forNotebook: true }),
      expects: expectedTagValue(tag),
      free_text: isFreeTextTag(tag),
    },
  };
}

type Db = Pick<PrismaClient, 'tagAssignment' | '$queryRaw' | '$executeRaw'>;

/** What may not change once a value exists: `one choice` may become several. */
function shape(value: TagValueDefinition | null | undefined): string {
  return value ? [value.kind, value.type ?? ''].join(':') : 'free text';
}

/**
 * Refuses a change that would leave values nobody can read. Everything else is
 * fine: values that no longer fit are marked by {@link recheckTagValues}.
 */
export async function assertTagMayChange(
  db: Db,
  tagId: string,
  from: Record<string, unknown>,
  to: Record<string, unknown>,
): Promise<void> {
  if (!isTag(from)) return;
  const before = (from as TagDefinition).value;
  const after = (to as TagDefinition).value;
  const otherKind =
    !isTag(to) ||
    shape(before) !== shape(after) ||
    Boolean(before?.multiple && !after?.multiple);
  const gone =
    before?.kind === 'choice' && after?.kind === 'choice'
      ? (before.options ?? [])
          .map((option) => option.key)
          .filter((key) => !after.options?.some((option) => option.key === key))
      : [];
  if (!otherKind && !gone.length) return;

  const used = await db.tagAssignment.count({
    where: {
      tagId,
      state: 'SET',
      ...(otherKind ? {} : { valueKeys: { hasSome: gone } }),
    },
  });
  if (!used) return;
  throw new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code: otherKind ? 'TAG_KIND_FIXED' : 'TAG_CHOICE_IN_USE',
    used,
    message: otherKind
      ? `This tag is set ${used} times, so its kind cannot change. Create another tag, or remove the values first.`
      : `${gone.join(', ')} is still set ${used} times. Switch the choice off instead: what is set stays, and nobody can set it again.`,
  });
}

/** How many of its values a changed definition would no longer allow. */
export async function countOutdated(
  db: Db,
  tagId: string,
  tag: TagDefinition,
): Promise<number> {
  return (await recheck(db, tagId, tag)).reduce(
    (sum, group) => sum + (group.valid ? 0 : group.count),
    0,
  );
}

interface ValueGroup {
  targetType: string;
  value: Prisma.JsonValue;
  count: number;
}

/** Values are few where rows are many: each different one is checked once. */
async function recheck(db: Db, tagId: string, tag: TagDefinition) {
  const groups = await db.$queryRaw<ValueGroup[]>`
    SELECT target_type AS "targetType", value, count(*)::int AS count
      FROM tag_assignments
     WHERE tag_id = ${tagId} AND state = 'SET'
     GROUP BY target_type, value`;
  const checker = tagChecker(tag);
  const places = new Set(
    tagPlaces(tag).map((place: TagPlace) => TARGET_TYPES[place] as string),
  );
  return groups.map((group) => {
    // One choice became several: a value is now a list of one.
    const result = checker.check(
      tag.value?.multiple ? storedTagValue(tag, group.value) : group.value,
    );
    return {
      ...group,
      result,
      valid: result.ok && places.has(group.targetType),
    };
  });
}

const BATCH = 5_000;

/**
 * Marks what a changed tag no longer allows, and unmarks what it allows again.
 * No value is changed or removed (R5), only one choice becomes a list of one.
 */
export async function recheckTagValues(
  db: Db,
  tagId: string,
  tag: TagDefinition,
): Promise<void> {
  const groups = await recheck(db, tagId, tag);
  for (let at = 0; at < groups.length; at += BATCH) {
    const rows = groups.slice(at, at + BATCH).map((group) => ({
      target_type: group.targetType,
      old: group.value,
      value:
        tag.value?.multiple && !Array.isArray(group.value)
          ? [group.value]
          : group.value,
      valid: group.valid,
    }));
    await db.$executeRaw`
      UPDATE tag_assignments t
         SET valid = n.valid, value = n.value
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
             AS n(target_type text, old jsonb, value jsonb, valid boolean)
       WHERE t.tag_id = ${tagId} AND t.state = 'SET'
         AND t.target_type = n.target_type AND t.value = n.old
         AND (t.valid, t.value) IS DISTINCT FROM (n.valid, n.value)`;
  }
}

/**
 * A link that got another relation keeps its tags (§2 "Links"). Where the other
 * link has the tag already, that one stays.
 */
export async function moveLinkTags(
  db: Db,
  link: { fromId: string; toId: string; relation: string },
  relation: string,
): Promise<void> {
  if (link.relation === relation) return;
  await db.$executeRaw`
    UPDATE tag_assignments t SET link_relation = ${relation}
     WHERE t.target_type = 'LINK' AND t.link_from_id = ${link.fromId}
       AND t.link_to_id = ${link.toId} AND t.link_relation = ${link.relation}
       AND NOT EXISTS (
         SELECT 1 FROM tag_assignments o
          WHERE o.tag_id = t.tag_id AND o.target_type = 'LINK'
            AND o.link_from_id = ${link.fromId} AND o.link_to_id = ${link.toId}
            AND o.link_relation = ${relation} AND o.origin = t.origin
            AND o.asserted_by_source_id IS NOT DISTINCT FROM t.asserted_by_source_id)`;
  await db.$executeRaw`
    DELETE FROM tag_assignments
     WHERE target_type = 'LINK' AND link_from_id = ${link.fromId}
       AND link_to_id = ${link.toId} AND link_relation = ${link.relation}`;
}
