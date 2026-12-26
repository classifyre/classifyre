import type { AssetType, PrismaClient } from '@prisma/client';
import { STORAGE_KINDS } from './storage-kinds';

export interface StorageUse {
  /** Workflows that keep results there, or still have earlier ones there. */
  workflows: { id: string; name: string; container: string; now: boolean }[];
  /** Sources whose uploaded files are there, or go there. */
  sources: { id: string; name: string; container: string; now: boolean }[];
}

/** What keeps files in a source. */
export async function storageUse(
  db: Pick<
    PrismaClient,
    'workflow' | 'workflowRun' | 'source' | 'uploadedSourceFile'
  >,
  sourceId: string,
): Promise<StorageUse> {
  const there = { storagePlace: { sourceId } };
  const place = { storagePlace: { select: { container: true } } };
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
    storagePlace: { container: string } | null;
  };
  const merged = (now: Row[], before: Row[]) => {
    const out = new Map<string, StorageUse['workflows'][number]>();
    for (const [rows, current] of [
      [now, true],
      [before, false],
    ] as const) {
      for (const { id, name, storagePlace } of rows) {
        const container = storagePlace?.container ?? '';
        const key = `${id} ${container}`;
        if (!out.has(key)) out.set(key, { id, name, container, now: current });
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

/** What is kept in a source, in words; null when nothing is. */
export function keptThere(use: StorageUse): string | null {
  const names = (rows: StorageUse['workflows']) =>
    [...new Set(rows.map(({ name }) => name))].slice(0, 5).join(', ');
  const parts = [
    ...(use.workflows.length ? [`results of ${names(use.workflows)}`] : []),
    ...(use.sources.length ? [`uploads of ${names(use.sources)}`] : []),
  ];
  return parts.length ? parts.join('; ') : null;
}

/** Why a source cannot go yet, or null. */
export function storageUseRefusal(use: StorageUse): string | null {
  const kept = keptThere(use);
  return (
    kept &&
    `Files are kept in this source: ${kept}. Choose other storage there and run the workflows twice, or delete them first.`
  );
}

type Setup = { type: AssetType; config: unknown };

/**
 * Why a change would lose what is kept in a source, if anything is: it leads
 * to another server, or can no longer keep anything. Null for every other
 * change, such as new keys or what it scans.
 */
export function storageChangeProblem(
  before: Setup,
  after: Setup,
): string | null {
  const kind = STORAGE_KINDS[before.type];
  if (!kind) return null;
  if (
    before.type !== after.type ||
    kind.server(before.config) !== kind.server(after.config)
  ) {
    return 'It has to stay connected to the same server. Add a source of its own for the other one.';
  }
  // One that was refused already may be changed in any way that helps.
  return kind.refusal(before.config) ? null : kind.refusal(after.config);
}
