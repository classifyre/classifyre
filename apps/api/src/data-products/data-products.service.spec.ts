import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Principal } from '../identity/identity.service';
import type { ClsPerson } from '../identity/iam-access-policy';
import { DataProductsService } from './data-products.service';

describe('DataProductsService', () => {
  const principal = {
    kind: 'person',
    ref: 'user:alice',
    tenant: { id: 'tenant-1' },
  } as unknown as Principal;

  const person: ClsPerson = {
    actorRef: 'user:alice',
    userId: 'alice',
    groupIds: ['grp-data', 'grp-fin'],
    tenantId: 'tenant-1',
    roles: [],
  } as unknown as ClsPerson;

  function createHarness(opts?: {
    capabilities?: string[];
    blocks?: Array<{
      id: string;
      dataProductId: string;
      scopeType: string;
      scopeId: string;
      reason: string | null;
      blockedBy: string | null;
      blockedAt: Date;
      liftedBy: string | null;
      liftedAt: Date | null;
    }>;
  }) {
    const caps = new Set(
      opts?.capabilities ?? ['data_product.publish', 'data_product.manage'],
    );
    const activeBlocks = [...(opts?.blocks ?? [])];
    const createdInputPorts: Array<Record<string, unknown>> = [];
    const updatedInputPorts: Array<{ where: unknown; data: unknown }> = [];
    const createdBlocks: Array<Record<string, unknown>> = [];
    const liftedBlocks: Array<{ where: unknown; data: unknown }> = [];
    const upsertedGrants: Array<Record<string, unknown>> = [];
    const recordedEvents: Array<Record<string, unknown>> = [];

    const tx = {
      asset: {
        create: jest.fn(() => Promise.resolve({})),
        update: jest.fn(() => Promise.resolve({})),
        findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
        findMany: jest.fn(() =>
          Promise.resolve([
            { id: 'asset-orders', sourceId: 'src-erp' },
            { id: 'asset-invoices', sourceId: 'src-erp' },
          ]),
        ),
      },
      dataProduct: {
        update: jest.fn(() => Promise.resolve({})),
      },
      dataProductOutputPort: {
        create: jest.fn(() => Promise.resolve({})),
        update: jest.fn(() => Promise.resolve({})),
      },
      dataProductInputPort: {
        findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          createdInputPorts.push(data);
          return Promise.resolve({
            id: `ip-${createdInputPorts.length}`,
            ...data,
          });
        }),
        update: jest.fn((args: { where: unknown; data: unknown }) => {
          updatedInputPorts.push(args);
          return Promise.resolve({});
        }),
        updateMany: jest.fn((args: { where: unknown; data: unknown }) => {
          updatedInputPorts.push(args);
          return Promise.resolve({ count: 1 });
        }),
      },
      dataProductBlock: {
        findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(
            activeBlocks.find(
              (b) =>
                b.dataProductId === where.dataProductId &&
                b.scopeType === where.scopeType &&
                b.scopeId === where.scopeId &&
                b.liftedAt === null,
            ) ?? null,
          ),
        ),
        findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(
            activeBlocks.filter(
              (b) =>
                b.dataProductId === where.dataProductId && b.liftedAt === null,
            ),
          ),
        ),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: `blk-${createdBlocks.length + 1}`,
            blockedAt: new Date(),
            liftedBy: null,
            liftedAt: null,
            ...data,
          };
          createdBlocks.push(row);
          activeBlocks.push(row as (typeof activeBlocks)[number]);
          return Promise.resolve(row);
        }),
        update: jest.fn(() => Promise.resolve({})),
        updateMany: jest.fn(
          (args: {
            where: Record<string, unknown>;
            data: Record<string, unknown>;
          }) => {
            liftedBlocks.push(args);
            for (const b of activeBlocks) {
              if (
                b.dataProductId === args.where.dataProductId &&
                b.scopeType === args.where.scopeType &&
                b.scopeId === args.where.scopeId &&
                b.liftedAt === null
              ) {
                b.liftedAt = args.data.liftedAt as Date;
                b.liftedBy = args.data.liftedBy as string | null;
              }
            }
            return Promise.resolve({ count: 1 });
          },
        ),
      },
      governanceRole: {
        create: jest.fn(() => Promise.resolve({})),
      },
      assetGovernance: {
        create: jest.fn(() => Promise.resolve({})),
      },
    };

    const prisma = {
      $transaction: jest.fn((fnOrArr: unknown) =>
        typeof fnOrArr === 'function' ? fnOrArr(tx) : Promise.resolve(fnOrArr),
      ),
      asset: tx.asset,
      source: {
        findFirst: jest.fn(() =>
          Promise.resolve({
            id: 'src-dp',
            type: 'DATA_PRODUCT',
            sqlName: 'products',
          }),
        ),
        findUnique: jest.fn(() =>
          Promise.resolve({ id: 'src-erp', name: 'ERP' }),
        ),
      },
      finding: {
        findMany: jest.fn(() => Promise.resolve([])),
      },
      edge: {
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        createMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
      governanceRole: {
        findMany: jest.fn(() =>
          Promise.resolve([
            {
              scopeType: 'ASSET',
              scopeId: 'asset-orders',
              role: 'OWNER',
              principalRef: 'user:alice',
              dateOut: null,
            },
          ]),
        ),
      },
      dataProduct: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: tx.dataProduct.update,
      },
      dataProductOutputPort: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        update: tx.dataProductOutputPort.update,
      },
      dataProductInputPort: tx.dataProductInputPort,
      dataProductBlock: tx.dataProductBlock,
      dataProductGrant: {
        findMany: jest.fn(() => Promise.resolve([])),
        upsert: jest.fn(({ create }: { create: Record<string, unknown> }) => {
          upsertedGrants.push(create);
          return Promise.resolve({ id: 'dp-grant-1', ...create });
        }),
      },
      dataConnectionExposure: {
        upsert: jest.fn(() => Promise.resolve({})),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
    };

    const cls = {
      isActive: () => true,
      get: jest.fn((key: unknown) =>
        String(key).includes('PRINCIPAL') ? principal : person,
      ),
    };
    const actors = {
      workspaceId: () => 'ws-1',
      current: () => ({
        kind: 'person',
        id: 'user:alice',
        ref: 'user:alice',
        displayName: 'Alice',
      }),
    };
    const directory = {
      names: jest.fn(() => Promise.resolve(new Map())),
    };
    const audit = { record: jest.fn(() => Promise.resolve()) };
    const catalog = {
      invalidate: jest.fn(),
      catalog: jest.fn(() =>
        Promise.resolve({
          sources: [
            {
              id: 'src-erp',
              tables: [
                {
                  assetId: 'asset-orders',
                  canQuery: true,
                  location: { kind: 'table' },
                },
                {
                  assetId: 'asset-invoices',
                  canQuery: true,
                  location: { kind: 'table' },
                },
              ],
            },
          ],
        }),
      ),
      tables: jest.fn(() =>
        Promise.resolve({
          sources: [{ id: 'src-erp', name: 'ERP' }],
          tables: [
            {
              assetId: 'asset-orders',
              sourceId: 'src-erp',
              sqlName: 'erp.public.orders',
              name: 'orders',
              sourceName: 'ERP',
              columns: [{ name: 'id', type: 'INTEGER' }],
              location: { kind: 'table' },
              canQuery: true,
            },
            {
              assetId: 'asset-invoices',
              sourceId: 'src-erp',
              sqlName: 'erp.public.invoices',
              name: 'invoices',
              sourceName: 'ERP',
              columns: [{ name: 'id', type: 'INTEGER' }],
              location: { kind: 'table' },
              canQuery: true,
            },
          ],
        }),
      ),
    };
    const runs = {
      describe: jest.fn(() =>
        Promise.resolve({
          description: {
            columns: [{ name: 'id', type: 'INTEGER' }],
            tables: ['erp.public.orders'],
            lineage: [],
          },
        }),
      ),
    };

    let unavailableCb:
      | ((e: {
          dataProductId: string;
          outputPortId: string;
          backingAssetId: string;
          owningGroupId: string;
          reason: string;
        }) => Promise<void> | void)
      | undefined;
    let qualityCb:
      ((assetIds: readonly string[]) => Promise<void> | void) | undefined;
    let grantCb:
      | ((event: {
          action: 'added' | 'removed';
          tenantId: string;
          subjectType: string;
          subjectId: string;
          roleKey: string;
          scopeType: 'asset' | 'source' | 'workspace';
          scopeId: string;
        }) => Promise<void> | void)
      | undefined;

    const resolver = {
      onUnavailable: jest.fn((cb) => {
        unavailableCb = cb;
      }),
      catalogForGroup: jest.fn(() =>
        Promise.resolve({
          sources: [
            {
              id: 'src-erp',
              tables: [
                {
                  assetId: 'asset-orders',
                  canQuery: true,
                  location: { kind: 'table' },
                },
                {
                  assetId: 'asset-invoices',
                  canQuery: true,
                  location: { kind: 'table' },
                },
              ],
            },
          ],
        }),
      ),
    };
    const access = {
      addGrant: jest.fn(() => Promise.resolve({ id: 'iam-grant-1' })),
      removeGrant: jest.fn(() => Promise.resolve({})),
      onGrantChanged: jest.fn((cb) => {
        grantCb = cb;
      }),
    };
    const notifier = {
      dataProductInputLinked: jest.fn(() => Promise.resolve()),
      dataProductBlocked: jest.fn(() => Promise.resolve()),
      dataProductUnavailable: jest.fn(() => Promise.resolve()),
      dataProductAccessRequested: jest.fn(() => Promise.resolve()),
      dataProductAccessDecided: jest.fn(() => Promise.resolve()),
    };
    const policy = {
      check: jest.fn((_actor: unknown, cap: string) =>
        Promise.resolve({ allow: caps.has(cap) }),
      ),
      capabilities: jest.fn(() => Promise.resolve([...caps])),
    };
    const events = {
      record: jest.fn((evt: Record<string, unknown>) => {
        recordedEvents.push(evt);
        return Promise.resolve();
      }),
    };
    const quality = {
      onEvaluationFinished: jest.fn((cb) => {
        qualityCb = cb;
      }),
    };

    const service = new DataProductsService(
      prisma as never,
      cls as never,
      actors as never,
      directory as never,
      audit as never,
      catalog as never,
      runs as never,
      resolver as never,
      access as never,
      notifier as never,
      policy as never,
      events as never,
      quality as never,
    );

    return {
      service,
      prisma,
      tx,
      resolver,
      access,
      notifier,
      events,
      quality,
      createdInputPorts,
      updatedInputPorts,
      createdBlocks,
      liftedBlocks,
      upsertedGrants,
      recordedEvents,
      triggerUnavailable: (
        e: Parameters<NonNullable<typeof unavailableCb>>[0],
      ) => unavailableCb?.(e),
      triggerQualityFinished: (ids: readonly string[]) => qualityCb?.(ids),
      triggerGrantChanged: (e: Parameters<NonNullable<typeof grantCb>>[0]) =>
        grantCb?.(e),
    };
  }

  describe('upstream block persistence and anti-bypass', () => {
    it('persists a product-level DataProductBlock when blockInput is called', async () => {
      const h = createHarness();
      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:bob',
        stewardUserRefs: [],
        outputPorts: [],
      });
      h.prisma.asset.findUnique = jest.fn(() =>
        Promise.resolve({
          id: 'asset-orders',
          name: 'orders',
          sourceId: 'src-erp',
        }),
      );
      h.prisma.dataProductInputPort.findMany.mockResolvedValue([
        {
          id: 'ip-1',
          sourceAssetId: 'asset-orders',
          outputPort: { portName: 'orders', backingAssetId: 'backing-1' },
        },
      ]);
      jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
      jest.spyOn(h.service, 'usesOf').mockResolvedValue([]);

      await h.service.blockInput('dp-1', {
        scopeType: 'asset',
        scopeId: 'asset-orders',
        reason: 'Contains unmasked SSN',
      });

      expect(h.createdBlocks).toHaveLength(1);
      expect(h.createdBlocks[0]).toMatchObject({
        dataProductId: 'dp-1',
        scopeType: 'asset',
        scopeId: 'asset-orders',
        reason: 'Contains unmasked SSN',
      });
      expect(h.recordedEvents.map((e) => e.type)).toContain(
        'data_product.input_blocked',
      );
    });

    it('starts a new Output Port input port BLOCKED when an active asset block exists on the product', async () => {
      const blockedAt = new Date('2026-12-16T10:00:00Z');
      const h = createHarness({
        blocks: [
          {
            id: 'blk-1',
            dataProductId: 'dp-1',
            scopeType: 'asset',
            scopeId: 'asset-orders',
            reason: 'Owner blocked orders',
            blockedBy: 'user:owner',
            blockedAt,
            liftedBy: null,
            liftedAt: null,
          },
        ],
      });

      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:alice',
        stewardUserRefs: [],
        owningGroupId: 'grp-data',
        sqlGatewayOpen: false,
        outputPorts: [{ id: 'port-1', portName: 'orders' }],
      });
      jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
      jest.spyOn(h.service, 'get').mockResolvedValue({ id: 'dp-1' } as never);

      await h.service.addOutputPort(principal, 'dp-1', {
        portName: 'orders_v2',
        portType: 'governed_table',
        sourceAssetId: 'asset-orders',
        selectedColumns: ['id'],
      });

      expect(h.createdInputPorts).toHaveLength(1);
      expect(h.createdInputPorts[0]).toMatchObject({
        dataProductId: 'dp-1',
        sourceAssetId: 'asset-orders',
        isBlocked: true,
        blockedScopeType: 'asset',
        blockedScopeId: 'asset-orders',
        blockedBy: 'user:owner',
        blockedReason: 'Owner blocked orders',
      });
      // Also emits data_product.input_linked domain event
      expect(h.recordedEvents.map((e) => e.type)).toContain(
        'data_product.input_linked',
      );
    });

    it('re-applies an active source-level block when updateOutputPort adds a new table from the blocked source', async () => {
      const blockedAt = new Date('2026-12-16T10:00:00Z');
      const h = createHarness({
        blocks: [
          {
            id: 'blk-src',
            dataProductId: 'dp-1',
            scopeType: 'source',
            scopeId: 'src-erp',
            reason: 'ERP frozen',
            blockedBy: 'user:owner',
            blockedAt,
            liftedBy: null,
            liftedAt: null,
          },
        ],
      });

      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:alice',
        stewardUserRefs: [],
        owningGroupId: 'grp-data',
        outputPorts: [
          {
            id: 'port-1',
            portName: 'main',
            portType: 'live_sql',
            backingAssetId: 'backing-1',
            owningGroupId: 'grp-data',
            sqlDefinition: 'SELECT 1',
            sourceAssetId: null,
            selectedColumns: [],
            inputs: [],
            revision: 1,
          },
        ],
      });
      (
        h.service as unknown as { runs: { describe: jest.Mock } }
      ).runs.describe.mockResolvedValue({
        description: {
          columns: [{ name: 'id', type: 'INTEGER' }],
          tables: ['erp.public.invoices'],
          lineage: [],
        },
      });
      jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
      jest.spyOn(h.service, 'get').mockResolvedValue({ id: 'dp-1' } as never);

      await h.service.updateOutputPort('dp-1', 'port-1', {
        sqlDefinition: 'SELECT id FROM erp.public.invoices',
      });

      expect(h.createdInputPorts).toHaveLength(1);
      expect(h.createdInputPorts[0]).toMatchObject({
        sourceAssetId: 'asset-invoices',
        isBlocked: true,
        blockedScopeType: 'source',
        blockedScopeId: 'src-erp',
        blockedReason: 'ERP frozen',
      });
    });

    it('keeps an Input Port blocked under a remaining source block when an asset block is lifted', async () => {
      const blockedAt = new Date('2026-12-16T10:00:00Z');
      const h = createHarness({
        blocks: [
          {
            id: 'blk-asset',
            dataProductId: 'dp-1',
            scopeType: 'asset',
            scopeId: 'asset-orders',
            reason: 'Asset block',
            blockedBy: 'user:owner',
            blockedAt,
            liftedBy: null,
            liftedAt: null,
          },
          {
            id: 'blk-src',
            dataProductId: 'dp-1',
            scopeType: 'source',
            scopeId: 'src-erp',
            reason: 'Source block still active',
            blockedBy: 'user:owner',
            blockedAt,
            liftedBy: null,
            liftedAt: null,
          },
        ],
      });

      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:bob',
        stewardUserRefs: [],
        outputPorts: [],
      });
      h.prisma.dataProductInputPort.findFirst = jest.fn(() =>
        Promise.resolve({
          id: 'ip-1',
          dataProductId: 'dp-1',
          sourceAssetId: 'asset-orders',
          isBlocked: true,
          blockedScopeType: 'asset',
          blockedScopeId: 'asset-orders',
          outputPort: { portName: 'orders', backingAssetId: 'backing-1' },
        }),
      );
      h.prisma.asset.findUnique = jest.fn(() =>
        Promise.resolve({
          id: 'asset-orders',
          name: 'orders',
          sourceId: 'src-erp',
        }),
      );
      h.tx.dataProductInputPort.findMany.mockResolvedValue([
        { id: 'ip-1', sourceAssetId: 'asset-orders' },
      ]);
      jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
      jest.spyOn(h.service, 'usesOf').mockResolvedValue([]);

      await h.service.unblockInput('dp-1', 'ip-1');

      expect(h.liftedBlocks).toHaveLength(1);
      expect(h.updatedInputPorts).toContainEqual({
        where: { id: 'ip-1' },
        data: expect.objectContaining({
          isBlocked: true,
          blockedScopeType: 'source',
          blockedScopeId: 'src-erp',
          blockedReason: 'Source block still active',
        }),
      });
    });
  });

  describe('grant compilation error handling (no silent failures)', () => {
    it('fails loudly and rolls back compiled IAM grants when a port grant fails', async () => {
      const h = createHarness();
      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:alice',
        stewardUserRefs: [],
        outputPorts: [
          { backingAssetId: 'backing-1' },
          { backingAssetId: 'backing-2' },
        ],
      });
      h.prisma.dataProductOutputPort.findMany.mockResolvedValue([
        { backingAssetId: 'backing-1' },
        { backingAssetId: 'backing-2' },
      ]);
      h.access.addGrant
        .mockResolvedValueOnce({ id: 'iam-grant-1' })
        .mockRejectedValueOnce(
          new ForbiddenException('GRANT_EXCEEDS_OWN_ACCESS'),
        );

      await expect(
        h.service.addGrant(principal, 'dp-1', { groupId: 'grp-consumers' }),
      ).rejects.toThrow(ForbiddenException);

      // Rolled back port #1 IAM grant and did NOT persist a bogus DataProductGrant
      expect(h.access.removeGrant).toHaveBeenCalledWith(
        principal,
        'iam-grant-1',
        'ws-1',
      );
      expect(h.upsertedGrants).toHaveLength(0);
    });
  });

  describe('health recomputation hooks', () => {
    it('recomputes health when ODCS quality finishes on an Output Port backing asset', async () => {
      const h = createHarness();
      h.service.onModuleInit();

      h.prisma.dataProductOutputPort.findMany.mockResolvedValue([
        { dataProductId: 'dp-1' },
        { dataProductId: 'dp-1' },
      ]);
      const recomputeSpy = jest
        .spyOn(h.service, 'recomputeHealth')
        .mockResolvedValue();

      await h.triggerQualityFinished(['backing-1']);

      expect(recomputeSpy).toHaveBeenCalledTimes(1);
      expect(recomputeSpy).toHaveBeenCalledWith('dp-1');
    });

    it('reconciles owning-group access and recomputes health when a group IAM grant changes', async () => {
      const h = createHarness();
      h.service.onModuleInit();

      h.prisma.dataProductOutputPort.findMany.mockResolvedValue([
        {
          id: 'port-1',
          dataProductId: 'dp-1',
          owningGroupId: 'grp-fin',
          unavailableAt: null,
          inputPorts: [
            {
              id: 'ip-1',
              sourceAssetId: 'asset-orders',
              owningGroupHasAccess: true,
            },
          ],
        },
      ]);
      // Owning group lost access to asset-orders
      h.resolver.catalogForGroup.mockResolvedValue({
        sources: [
          {
            id: 'src-erp',
            tables: [
              {
                assetId: 'asset-orders',
                canQuery: false,
                location: { kind: 'table' },
              },
            ],
          },
        ],
      });
      const recomputeSpy = jest
        .spyOn(h.service, 'recomputeHealth')
        .mockResolvedValue();

      await h.triggerGrantChanged({
        action: 'removed',
        tenantId: 'tenant-1',
        subjectType: 'group',
        subjectId: 'grp-fin',
        roleKey: 'data-reader',
        scopeType: 'asset',
        scopeId: 'ws-1/asset-orders',
      });

      expect(h.updatedInputPorts).toContainEqual({
        where: { id: 'ip-1' },
        data: expect.objectContaining({ owningGroupHasAccess: false }),
      });
      expect(h.tx.dataProductOutputPort.update).toHaveBeenCalledWith({
        where: { id: 'port-1' },
        data: expect.objectContaining({ unavailableAt: expect.any(Date) }),
      });
      expect(recomputeSpy).toHaveBeenCalledWith('dp-1');
    });
  });

  describe('lifecycle and certification gate enforcement', () => {
    it('rejects certifying a Data Product without data_product.certify capability', async () => {
      const h = createHarness({
        capabilities: ['data_product.manage', 'data_product.publish'],
      });
      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:alice',
        stewardUserRefs: [],
        lifecycleStatus: 'active',
        badge: 'none',
        healthStatus: 'healthy',
        outputPorts: [],
      });

      await expect(
        h.service.transitionLifecycle('dp-1', { badge: 'certified' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects certifying a Data Product that fails the Certification Gate', async () => {
      const h = createHarness({
        capabilities: ['data_product.manage', 'data_product.certify'],
      });
      h.prisma.dataProduct.findFirst.mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        ownerUserRef: 'user:alice',
        stewardUserRefs: [],
        lifecycleStatus: 'active',
        badge: 'none',
        healthStatus: 'blocked',
        description: '',
        outputPorts: [],
      });
      jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
      jest.spyOn(h.service, 'get').mockResolvedValue({
        id: 'dp-1',
        certificationGate: {
          passed: false,
          checks: [
            {
              key: 'health',
              passed: false,
              message: 'Product health is currently "blocked".',
            },
          ],
        },
      } as never);

      await expect(
        h.service.transitionLifecycle('dp-1', { badge: 'certified' }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
