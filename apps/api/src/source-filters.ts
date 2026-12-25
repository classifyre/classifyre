import { AssetType, Prisma, RunnerStatus } from '@prisma/client';
import { ENGINE_SOURCE_TYPES } from '@workspace/schemas/engine-sources';

const BUILT_IN = [AssetType.DATA_PRODUCT, AssetType.WORKFLOW];

/**
 * The sources people connect: everything but the built-in source of Data
 * Products and the ones workflows keep their results in.
 */
export const LISTED_SOURCES = {
  type: { notIn: BUILT_IN },
} satisfies Prisma.SourceWhereInput;

/**
 * Those of them that hold data. Counts of "your sources" and of their health
 * go through this: one that only runs code is never scanned.
 */
export const CONNECTED_SOURCES = {
  type: { notIn: [...BUILT_IN, ...ENGINE_SOURCE_TYPES] },
} satisfies Prisma.SourceWhereInput;

/**
 * Sources with a scan in flight. Requesting a run claims the source as RUNNING,
 * also while the run itself still queues. PENDING on a source means it has no
 * run: never scanned, or its last run was deleted.
 */
export const SOURCES_IN_FLIGHT = {
  runnerStatus: RunnerStatus.RUNNING,
} satisfies Prisma.SourceWhereInput;
