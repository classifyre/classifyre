import type { PrismaClient } from '@prisma/client';

export interface StorageUse {
  /** Workflows that keep results there, or still have earlier ones there. */
  workflows: { id: string; name: string; bucket: string; now: boolean }[];
  /** Sources whose uploaded files are there, or go there. */
  sources: { id: string; name: string; bucket: string; now: boolean }[];
}

/** What keeps files in an S3 source. */
export async function storageUse(
  db: Pick<
    PrismaClient,
    'workflow' | 'workflowRun' | 'source' | 'uploadedSourceFile'
  >,
  sourceId: string,
): Promise<StorageUse> {
  const there = { storagePlace: { sourceId } };
  const place = { storagePlace: { select: { bucket: true } } };
  const named = { select: { id: true, name: true } };
  const [workflows, runs, sources, files] = await Promise.all([
    db.workflow.findMany({
      where: there,
      select: { id: true, name: true, ...place },
      orderBy: { name: 'asc' },
    }),
    db.workflowRun.findMany({
      where: there,
      select: { workflow: named, ...place },
      distinct: ['workflowId', 'storagePlaceId'],
    }),
    db.source.findMany({
      where: there,
      select: { id: true, name: true, ...place },
      orderBy: { name: 'asc' },
    }),
    db.uploadedSourceFile.findMany({
      where: there,
      select: { source: named, ...place },
      distinct: ['sourceId', 'storagePlaceId'],
    }),
  ]);
  type Row = {
    id: string;
    name: string;
    storagePlace: { bucket: string } | null;
  };
  const merged = (now: Row[], before: Row[]) => {
    const out = new Map<string, StorageUse['workflows'][number]>();
    for (const [rows, current] of [
      [now, true],
      [before, false],
    ] as const) {
      for (const { id, name, storagePlace } of rows) {
        const bucket = storagePlace?.bucket ?? '';
        const key = `${id} ${bucket}`;
        if (!out.has(key)) out.set(key, { id, name, bucket, now: current });
      }
    }
    return [...out.values()];
  };
  return {
    workflows: merged(
      workflows,
      runs.map(({ workflow, storagePlace }) => ({ ...workflow, storagePlace })),
    ),
    sources: merged(
      sources,
      files.map(({ source, storagePlace }) => ({ ...source, storagePlace })),
    ),
  };
}

/** Why an S3 source cannot go yet, or null. */
export function storageUseRefusal(use: StorageUse): string | null {
  const names = (rows: StorageUse['workflows']) =>
    [...new Set(rows.map(({ name }) => name))].slice(0, 5).join(', ');
  const parts = [
    ...(use.workflows.length ? [`results of ${names(use.workflows)}`] : []),
    ...(use.sources.length ? [`uploads of ${names(use.sources)}`] : []),
  ];
  return parts.length
    ? `Files are kept in this source: ${parts.join('; ')}. Choose other storage there and run the workflows twice, or delete them first.`
    : null;
}
