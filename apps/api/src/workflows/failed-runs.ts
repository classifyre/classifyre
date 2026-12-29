import type { Prisma } from '@prisma/client';

/** Who starts a workflow's runs on its schedule. */
export const SCHEDULER_REF = 'system:scheduler';

type Runs = Pick<Prisma.TransactionClient, 'workflowRun'>;

/** Scheduled runs of a workflow that failed since its last good result. */
async function failing(
  db: Runs,
  workflowId: string,
): Promise<Prisma.WorkflowRunWhereInput> {
  const good = await db.workflowRun.findFirst({
    where: { workflowId, kind: 'RUN', status: 'SUCCESS' },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  return {
    workflowId,
    kind: 'RUN',
    status: 'ERROR',
    triggeredBy: SCHEDULER_REF,
    ...(good ? { createdAt: { gt: good.createdAt } } : {}),
  };
}

export async function failedRunsInARow(
  db: Runs,
  workflowId: string,
): Promise<number> {
  return db.workflowRun.count({ where: await failing(db, workflowId) });
}

/** When the first of them failed: since when it no longer works. */
export async function failingRunsSince(
  db: Runs,
  workflowId: string,
): Promise<Date | null> {
  const first = await db.workflowRun.findFirst({
    where: await failing(db, workflowId),
    orderBy: { createdAt: 'asc' },
    select: { finishedAt: true, createdAt: true },
  });
  return first ? (first.finishedAt ?? first.createdAt) : null;
}
