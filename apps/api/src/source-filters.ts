import { AssetType, Prisma, RunnerStatus } from '@prisma/client';

/**
 * The sources people connect: everything but the built-in source of Data
 * Products and the ones workflows keep their results in. Counts of "your
 * sources" go through this.
 */
export const CONNECTED_SOURCES = {
  type: { notIn: [AssetType.DATA_PRODUCT, AssetType.WORKFLOW] },
} satisfies Prisma.SourceWhereInput;

/**
 * Sources with a scan in flight. Requesting a run claims the source as RUNNING,
 * also while the run itself still queues. PENDING on a source means it has no
 * run: never scanned, or its last run was deleted.
 */
export const SOURCES_IN_FLIGHT = {
  runnerStatus: RunnerStatus.RUNNING,
} satisfies Prisma.SourceWhereInput;
