/* eslint-disable @typescript-eslint/require-await -- async mocks stand in for Prisma */
import { ConflictException } from '@nestjs/common';
import { ConnectionExposureService } from './connection-exposure.service';

type Exposure = {
  scopeType: 'ASSET' | 'SOURCE';
  scopeId: string;
  open?: boolean;
};

/**
 * A workspace with table `orders` (source `shop`) and one shared dataset
 * `ds` (built-in source `shared`) reading it.
 */
function setup(options: {
  exposures: Exposure[];
  status?: string;
  canGovern?: boolean;
  canManage?: boolean;
}) {
  let exposures = options.exposures.map((e) => ({ open: true, ...e }));
  const port = {
    id: 'port-1',
    dataProductId: 'dp-1',
    backingAssetId: 'ds',
    portName: 'orders_by_region',
    inputs: ['orders'],
    dataProduct: {
      slug: 'sales_reporting',
      lifecycleStatus: (options.status ?? 'DRAFT').toLowerCase(),
    },
    backingAsset: {
      sourceId: 'shared',
      governance: options.status ? { status: options.status } : null,
    },
  };
  const assets = [
    { id: 'orders', sourceId: 'shop', name: 'orders' },
    { id: 'customers', sourceId: 'shop', name: 'customers' },
    { id: 'ds', sourceId: 'shared', name: 'orders_by_region' },
  ];
  const refuse = jest.fn(() => {
    throw new Error('FORBIDDEN');
  });
  const prisma = {
    dataConnectionExposure: {
      findMany: jest.fn(
        async ({
          where,
        }: { where?: { OR?: Exposure[]; open?: boolean } } = {}) =>
          exposures.filter((e) => {
            if (where?.open !== undefined && e.open !== where.open) {
              return false;
            }
            if (where?.OR) {
              return where.OR.some(
                (o) => o.scopeType === e.scopeType && o.scopeId === e.scopeId,
              );
            }
            return true;
          }),
      ),
      upsert: jest.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: {
            scopeType_scopeId: {
              scopeType: 'ASSET' | 'SOURCE';
              scopeId: string;
            };
          };
          create: Exposure;
          update: Partial<Exposure>;
        }) => {
          const existing = exposures.find(
            (e) =>
              e.scopeType === where.scopeType_scopeId.scopeType &&
              e.scopeId === where.scopeType_scopeId.scopeId,
          );
          if (existing) {
            Object.assign(existing, update);
          } else {
            exposures.push({ open: true, ...create });
          }
        },
      ),
      deleteMany: jest.fn(async ({ where }: { where: Exposure }) => {
        exposures = exposures.filter(
          (e) =>
            !(e.scopeType === where.scopeType && e.scopeId === where.scopeId),
        );
      }),
    },
    dataProductOutputPort: {
      findMany: jest.fn(
        async ({ where }: { where?: { inputs?: { has: string } } } = {}) =>
          !where?.inputs || port.inputs.includes(where.inputs.has)
            ? [port]
            : [],
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { backingAssetId: string } }) =>
          where.backingAssetId === 'ds' ? port : null,
      ),
    },
    asset: {
      findMany: jest.fn(
        async ({
          where,
        }: {
          where: { id: { in: string[] }; sourceId?: string };
        }) =>
          assets.filter(
            (a) =>
              where.id.in.includes(a.id) &&
              (!where.sourceId || a.sourceId === where.sourceId),
          ),
      ),
    },
    source: { findMany: jest.fn(async () => []) },
  };
  const service = new ConnectionExposureService(
    prisma as never,
    { current: () => ({ ref: 'user:quill' }) } as never,
    { record: jest.fn() } as never,
    {
      mayGovernScope: async ({ scopeId }: { scopeId: string }) => ({
        allowed: options.canGovern ?? true,
        sourceId: assets.find((a) => a.id === scopeId)?.sourceId ?? scopeId,
        name: scopeId,
      }),
    } as never,
    {
      tables: async () => ({
        tables: [{ assetId: 'orders', sqlName: 'shop.public.orders' }],
      }),
    } as never,
    { canManage: async () => options.canManage ?? false, refuse } as never,
  );
  return { service, prisma, refuse };
}

describe('ConnectionExposureService and shared datasets (DQ §5.12)', () => {
  const both: Exposure[] = [
    { scopeType: 'ASSET', scopeId: 'orders' },
    { scopeType: 'ASSET', scopeId: 'ds' },
  ];

  it('refuses closing a table an active dataset open to connections reads', async () => {
    const { service, prisma } = setup({ exposures: both, status: 'ACTIVE' });
    const error = await service
      .setExposure('asset', 'orders', false)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'DATA_PRODUCTS_READ_TABLE',
      message: expect.stringContaining(
        'products.sales_reporting.orders_by_region',
      ),
    });
    expect(prisma.dataConnectionExposure.deleteMany).not.toHaveBeenCalled();
  });

  it('counts a dataset without a lifecycle as a draft', async () => {
    const { service } = setup({ exposures: both });
    await expect(service.setExposure('asset', 'orders', false)).rejects.toThrow(
      ConflictException,
    );
  });

  it('refuses closing the source the table is open through', async () => {
    const { service } = setup({
      exposures: [
        { scopeType: 'SOURCE', scopeId: 'shop' },
        { scopeType: 'SOURCE', scopeId: 'shared' },
      ],
      status: 'ACTIVE',
    });
    await expect(service.setExposure('source', 'shop', false)).rejects.toThrow(
      ConflictException,
    );
  });

  it('closes once the dataset is deprecated or retired', async () => {
    for (const status of ['DEPRECATED', 'RETIRED']) {
      const { service } = setup({ exposures: both, status });
      await expect(
        service.setExposure('asset', 'orders', false),
      ).resolves.toMatchObject({ open: false });
    }
  });

  it('closes when the dataset itself is not open to connections', async () => {
    const { service } = setup({
      exposures: [{ scopeType: 'ASSET', scopeId: 'orders' }],
      status: 'ACTIVE',
    });
    await expect(
      service.setExposure('asset', 'orders', false),
    ).resolves.toMatchObject({ open: false });
  });

  it('closes a source whose read table stays open on its own', async () => {
    const { service } = setup({
      exposures: [...both, { scopeType: 'SOURCE', scopeId: 'shop' }],
      status: 'ACTIVE',
    });
    await expect(
      service.setExposure('source', 'shop', false),
    ).resolves.toMatchObject({ open: false });
  });

  it('opens a dataset only once its tables are open', async () => {
    const closed = setup({ exposures: [], status: 'ACTIVE' });
    await expect(
      closed.service.setExposure('asset', 'ds', true),
    ).rejects.toMatchObject({
      response: {
        code: 'OUTPUT_PORT_INPUTS_CLOSED',
        message: expect.stringContaining('shop.public.orders'),
      },
    });
    const open = setup({
      exposures: [{ scopeType: 'SOURCE', scopeId: 'shop' }],
      status: 'ACTIVE',
    });
    await expect(
      open.service.setExposure('asset', 'ds', true),
    ).resolves.toMatchObject({ open: true });
  });

  it('allows an asset to override an open source closed, and preserves overrides when source toggles', async () => {
    const { service } = setup({
      exposures: [{ scopeType: 'SOURCE', scopeId: 'shop', open: true }],
    });
    // Inheriting open initially
    await expect(
      service.exposureOf('asset', 'customers', 'shop'),
    ).resolves.toMatchObject({
      open: true,
      inheritedFromSource: true,
      overridden: false,
      sourceOpen: true,
    });

    // Override closed on the asset while the source remains open
    await expect(
      service.setExposure('asset', 'customers', false),
    ).resolves.toMatchObject({
      open: false,
      inheritedFromSource: false,
      overridden: true,
      sourceOpen: true,
    });

    // Toggling source closed then open preserves the closed override on customers
    await service.setExposure('source', 'shop', false);
    await service.setExposure('source', 'shop', true);
    await expect(
      service.exposureOf('asset', 'customers', 'shop'),
    ).resolves.toMatchObject({
      open: false,
      overridden: true,
      sourceOpen: true,
    });

    // Resetting to inherit restores source default (open)
    await expect(
      service.setExposure('asset', 'customers', true, { inherit: true }),
    ).resolves.toMatchObject({
      open: true,
      inheritedFromSource: true,
      overridden: false,
      sourceOpen: true,
    });
  });

  it('refuses closing an inherited table when an active open dataset reads it', async () => {
    const { service } = setup({
      exposures: [
        { scopeType: 'SOURCE', scopeId: 'shop', open: true },
        { scopeType: 'ASSET', scopeId: 'ds', open: true },
      ],
      status: 'ACTIVE',
    });
    await expect(service.setExposure('asset', 'orders', false)).rejects.toThrow(
      ConflictException,
    );
  });

  it('preserves explicit open override on an asset when the source is closed', async () => {
    const { service } = setup({
      exposures: [{ scopeType: 'ASSET', scopeId: 'customers', open: true }],
    });
    await service.setExposure('source', 'shop', true);
    await service.setExposure('source', 'shop', false);
    await expect(
      service.exposureOf('asset', 'customers', 'shop'),
    ).resolves.toMatchObject({
      open: true,
      overridden: true,
      sourceOpen: false,
    });
  });

  it('still refuses callers who neither govern the scope nor manage SQL connections', async () => {
    const { service, refuse } = setup({
      exposures: [],
      canGovern: false,
      canManage: false,
    });
    await expect(service.setExposure('source', 'shop', true)).rejects.toThrow(
      'FORBIDDEN',
    );
    expect(refuse).toHaveBeenCalledWith('asset.govern');
  });
});
