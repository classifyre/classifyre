import { BadRequestException } from '@nestjs/common';
import type { TagPlace } from '@workspace/schemas/tag-values';

/** What a tag is set on. One of four places, as the table stores it. */
export type TagTarget =
  | { type: 'asset'; assetId: string }
  | { type: 'column'; assetId: string; column: string }
  | { type: 'data_product'; dataProductId: string }
  | { type: 'link'; fromId: string; toId: string; relation: string };

export const TARGET_TYPES = {
  asset: 'ASSET',
  column: 'COLUMN',
  data_product: 'DATA_PRODUCT',
  link: 'LINK',
} as const satisfies Record<TagPlace, string>;

/** The columns of `tag_assignments` that say where. */
export function targetColumns(target: TagTarget) {
  const none = {
    assetId: null,
    columnName: null,
    dataProductId: null,
    linkFromId: null,
    linkToId: null,
    linkRelation: null,
  };
  const targetType = TARGET_TYPES[target.type];
  switch (target.type) {
    case 'asset':
      return { ...none, targetType, assetId: target.assetId };
    case 'column':
      return {
        ...none,
        targetType,
        assetId: target.assetId,
        columnName: target.column,
      };
    case 'data_product':
      return { ...none, targetType, dataProductId: target.dataProductId };
    case 'link':
      return {
        ...none,
        targetType,
        linkFromId: target.fromId,
        linkToId: target.toId,
        linkRelation: target.relation,
      };
  }
}

/** As PostgreSQL generates `target_key` (see the migration). */
export function targetKey(target: TagTarget): string {
  switch (target.type) {
    case 'asset':
      return `asset:${target.assetId}`;
    case 'column':
      return `column:${target.assetId}:${target.column}`;
    case 'data_product':
      return `data_product:${target.dataProductId}`;
    case 'link':
      return `link:${target.fromId}:${target.toId}:${target.relation}`;
  }
}

/** The place a row is on; the other way round of {@link targetColumns}. */
export function targetOf(row: {
  targetType: string;
  assetId: string | null;
  columnName: string | null;
  dataProductId: string | null;
  linkFromId: string | null;
  linkToId: string | null;
  linkRelation: string | null;
}): TagTarget {
  switch (row.targetType) {
    case 'COLUMN':
      return {
        type: 'column',
        assetId: row.assetId!,
        column: row.columnName!,
      };
    case 'DATA_PRODUCT':
      return { type: 'data_product', dataProductId: row.dataProductId! };
    case 'LINK':
      return {
        type: 'link',
        fromId: row.linkFromId!,
        toId: row.linkToId!,
        relation: row.linkRelation!,
      };
    default:
      return { type: 'asset', assetId: row.assetId! };
  }
}

const FIELDS: Record<TagPlace, readonly string[]> = {
  asset: ['assetId'],
  column: ['assetId', 'column'],
  data_product: ['dataProductId'],
  link: ['fromId', 'toId', 'relation'],
};

/** Reads a target from a request: there is no global ValidationPipe. */
export function readTarget(input: unknown): TagTarget {
  const given = (input ?? {}) as Record<string, unknown>;
  const type = given.type as TagPlace;
  const fields = Object.hasOwn(FIELDS, type ?? '') ? FIELDS[type] : undefined;
  if (!fields)
    throw new BadRequestException(
      `target.type is one of ${Object.keys(FIELDS).join(', ')}.`,
    );
  for (const field of fields)
    if (typeof given[field] !== 'string' || !given[field])
      throw new BadRequestException(
        `A target of type ${type} needs ${fields.join(', ')}.`,
      );
  return Object.fromEntries([
    ['type', type],
    ...fields.map((field) => [field, given[field]]),
  ]) as TagTarget;
}
