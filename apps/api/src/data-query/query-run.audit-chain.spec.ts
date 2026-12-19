import { QueryRunService } from './query-run.service';
import type { Actor } from '../identity/actor';

describe('QueryRunService transitive audit logging for chained Data Products', () => {
  it('logs reads across direct and transitive upstream tables in a chained Data Product', async () => {
    const ports: Record<
      string,
      {
        id: string;
        backingAssetId: string;
        dataProductId: string;
        portName: string;
        inputs: string[];
        dataProduct: { slug: string };
      }
    > = {
      'backing-c': {
        id: 'port-c',
        backingAssetId: 'backing-c',
        dataProductId: 'dp-c',
        portName: 'exec_summary',
        inputs: ['backing-b'],
        dataProduct: { slug: 'exec' },
      },
      'backing-b': {
        id: 'port-b',
        backingAssetId: 'backing-b',
        dataProductId: 'dp-b',
        portName: 'regional_orders',
        inputs: ['backing-a', 'asset-customers'],
        dataProduct: { slug: 'regional' },
      },
      'backing-a': {
        id: 'port-a',
        backingAssetId: 'backing-a',
        dataProductId: 'dp-a',
        portName: 'clean_orders',
        inputs: ['asset-orders'],
        dataProduct: { slug: 'core' },
      },
    };

    const prisma = {
      dataProductOutputPort: {
        findMany: jest.fn(
          ({ where }: { where: { backingAssetId: { in: string[] } } }) =>
            Promise.resolve(
              where.backingAssetId.in.map((id) => ports[id]).filter(Boolean),
            ),
        ),
      },
    };

    const catalog = {
      tables: jest.fn(() =>
        Promise.resolve({
          tables: [
            {
              assetId: 'backing-b',
              sourceId: 'src-dp',
              sqlName: 'products.regional.regional_orders',
            },
            {
              assetId: 'backing-a',
              sourceId: 'src-dp',
              sqlName: 'products.core.clean_orders',
            },
            {
              assetId: 'asset-customers',
              sourceId: 'src-crm',
              sqlName: 'crm.public.customers',
            },
            {
              assetId: 'asset-orders',
              sourceId: 'src-erp',
              sqlName: 'erp.public.orders',
            },
          ],
        }),
      ),
    };

    const recorded: Array<Record<string, unknown>> = [];
    const audit = {
      record: jest.fn((entry: Record<string, unknown>) => {
        recorded.push(entry);
        return Promise.resolve();
      }),
    };

    const service = new QueryRunService(
      prisma as never,
      catalog as never,
      {} as never,
      {} as never,
      {} as never,
      audit as never,
      {} as never,
      {} as never,
      undefined,
    );

    const actor = {
      kind: 'person',
      id: 'user:analyst',
      ref: 'user:analyst',
      via: 'oidc',
    } as unknown as Actor;

    await (
      service as unknown as {
        auditDatasetInputs: (
          assetIds: string[],
          context: {
            actor: Actor;
            channel: 'rest';
            isExport: boolean;
            format: string | null;
            connectionId: string | null;
          },
        ) => Promise<void>;
      }
    ).auditDatasetInputs(['backing-c'], {
      actor,
      channel: 'rest',
      isExport: false,
      format: null,
      connectionId: null,
    });

    const byEntity = new Map(recorded.map((r) => [r.entityId as string, r]));
    expect([...byEntity.keys()].sort()).toEqual([
      'asset-customers',
      'asset-orders',
      'backing-a',
      'backing-b',
    ]);

    const ordersEvent = byEntity.get('asset-orders')!;
    expect(ordersEvent.entityName).toBe('erp.public.orders');
    expect(ordersEvent.changes).toEqual([
      {
        field: 'via',
        to: 'products.exec.exec_summary -> products.regional.regional_orders -> products.core.clean_orders',
      },
    ]);
    expect(ordersEvent.resources).toEqual(
      expect.arrayContaining([
        'asset:asset-orders',
        'source:src-erp',
        'data_product:dp-c',
        'output_port:backing-c',
        'data_product:dp-b',
        'output_port:backing-b',
        'data_product:dp-a',
        'output_port:backing-a',
      ]),
    );
  });
});
