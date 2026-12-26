import type { PrismaService } from '../prisma.service';

export interface WorkflowProduct {
  id: string;
  name: string;
  slug: string;
}

/**
 * The Data Product each of these workflows builds. It holds the workflow until
 * it is retired or the port is deleted; no other may share an output of it.
 */
export async function workflowProducts(
  prisma: Pick<PrismaService, 'dataProductOutputPort'>,
  workflowIds: readonly string[],
): Promise<Map<string, WorkflowProduct>> {
  if (!workflowIds.length) return new Map();
  const ports = await prisma.dataProductOutputPort.findMany({
    where: {
      workflowId: { in: [...workflowIds] },
      dataProduct: { lifecycleStatus: { not: 'retired' } },
    },
    // Whoever was first keeps it, should there be two from before this rule.
    orderBy: { createdAt: 'desc' },
    select: {
      workflowId: true,
      dataProduct: { select: { id: true, name: true, slug: true } },
    },
  });
  return new Map(ports.map((port) => [port.workflowId!, port.dataProduct]));
}
