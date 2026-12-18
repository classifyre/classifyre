import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Principal } from '../identity/identity.service';
import type { ClsPerson } from '../identity/iam-access-policy';
import { validateOdps } from '../standards/bitol';
import { countInputs, DataProductsService } from './data-products.service';

const DOMAIN = { id: 'dom-sales', key: 'sales', term: 'Sales' };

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
    /** Consent each input has; a table not named here needs none. */
    consents?: Record<string, string>;
    versions?: Array<Record<string, unknown> & { id: string }>;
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

    const versions = opts?.versions ?? [];
    const tx = {
      asset: {
        delete: jest.fn(() => Promise.resolve({})),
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
        create: jest.fn(() => Promise.resolve({})),
        update: jest.fn(() => Promise.resolve({})),
        updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      },
      dataProductOutputPort: {
        create: jest.fn(() => Promise.resolve({})),
        update: jest.fn(() => Promise.resolve({})),
        updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
        delete: jest.fn(() => Promise.resolve({})),
      },
      dataProductGlossaryTerm: {
        createMany: jest.fn(() => Promise.resolve({ count: 1 })),
        deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
      },
      dataProductVersion: {
        create: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'v-new', ...data }),
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id?: string };
            data: Record<string, unknown>;
          }) =>
            Promise.resolve({
              ...versions.find((v) => v.id === where.id),
              ...data,
            }),
        ),
      },
      assetColumnAnnotation: {
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        createMany: jest.fn(() => Promise.resolve({ count: 0 })),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
      assetRowPolicy: {
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
        create: jest.fn(() => Promise.resolve({})),
      },
      assetRowRule: {
        createMany: jest.fn(() => Promise.resolve({})),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
      edge: { deleteMany: jest.fn(() => Promise.resolve({ count: 0 })) },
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
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        createMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
      assetGovernance: {
        findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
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
      dataProductGlossaryTerm: {
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
      },
      dataProduct: {
        findFirst: jest.fn(),
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        findUnique: jest.fn(),
        update: tx.dataProduct.update,
        updateMany: tx.dataProduct.updateMany,
      },
      dataProductOutputPort: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
        create: tx.dataProductOutputPort.create,
        update: tx.dataProductOutputPort.update,
        updateMany: tx.dataProductOutputPort.updateMany,
      },
      dataProductVersion: {
        findMany: jest.fn(() => Promise.resolve(versions)),
        findFirst: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(versions.find((v) => v.id === where.id) ?? null),
        ),
        update: jest.fn(() => Promise.resolve({})),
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
      requestPrincipal: jest.fn(() => Promise.resolve({ person })),
      floorsOf: jest.fn(() => Promise.resolve(new Map())),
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
      dataProductClaimed: jest.fn(() => Promise.resolve()),
    };
    const consents = {
      evaluate: jest.fn((_product: unknown, ids: readonly string[]) =>
        Promise.resolve(
          new Map(
            ids.map((assetId) => {
              const status = opts?.consents?.[assetId] ?? 'not_required';
              return [
                assetId,
                {
                  assetId,
                  kind:
                    status === 'not_required'
                      ? 'catalog_asset'
                      : 'governed_asset',
                  status,
                  reason:
                    status === 'not_required' ? 'ungoverned' : 'awaiting_owner',
                  basisRole: null,
                  basisRef: null,
                  subject: { assetId, roles: [], upstreamProduct: null },
                  row: null,
                },
              ] as const;
            }),
          ),
        ),
      ),
      record: jest.fn(() => Promise.resolve(new Map())),
      mayDecide: jest.fn(() => Promise.resolve(true)),
      assertGroupChange: jest.fn(() => Promise.resolve()),
      decide: jest.fn(() => Promise.resolve()),
      pendingFor: jest.fn(() => Promise.resolve([])),
      givenTo: jest.fn(() => Promise.resolve([])),
    };
    const shown = consents.evaluate;
    const governance = {
      contractRefs: jest.fn((ids: string[]) =>
        Promise.resolve(
          new Map(
            ids.map((id) => [id, { id: `asset:${id}`, version: '1.2.0' }]),
          ),
        ),
      ),
      exportContract: jest.fn(() =>
        Promise.resolve({ name: 'orders', contract: { kind: 'DataContract' } }),
      ),
    };
    const domains = {
      list: jest.fn(() => Promise.resolve([DOMAIN])),
      resolve: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((id) => ({ ...DOMAIN, id }))),
      ),
      terms: jest.fn((ids: string[] = []) =>
        Promise.resolve(ids.map((id) => ({ id, key: id, term: id }))),
      ),
      find: jest.fn((name: string) =>
        Promise.resolve(name.toLowerCase() === 'sales' ? DOMAIN : null),
      ),
      ensure: jest.fn((term: string) =>
        Promise.resolve({ id: 'dom-new', key: 'new', term }),
      ),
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
      { ...consents, shown } as never,
      governance as never,
      domains as never,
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
      consents,
      domains,
      governance,
      runs,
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
        sqlDefinition: 'SELECT id FROM erp.public.orders',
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

  /** A product of the team with one port; `port` says how far it is. */
  const productRow = (port: Record<string, unknown> = {}, over = {}) => ({
    id: 'dp-1',
    slug: 'eu_commercial',
    name: 'EU Commercial',
    description: '',
    ownerUserRef: 'user:alice',
    stewardUserRefs: [],
    owningGroupId: 'grp-data',
    lifecycleStatus: 'draft',
    currentVersion: '0.0.0',
    sqlGatewayOpen: false,
    createdBy: 'user:zoe',
    outputPorts: [
      {
        id: 'port-1',
        portName: 'main',
        displayName: 'Main',
        description: '',
        backingAssetId: null,
        owningGroupId: 'grp-data',
        isRequiredForHealth: true,
        sampleQueries: [],
        sqlDefinition: null,
        inputs: [],
        revision: 1,
        draftVersion: 4,
        draft: {
          spec: { tables: [], joins: [], groups: [] },
          sql: 'SELECT id FROM erp.public.orders',
          sqlEdited: true,
          inputs: ['asset-orders'],
        },
        ...port,
      },
    ],
    ...over,
  });

  const open = (
    h: ReturnType<typeof createHarness>,
    row: ReturnType<typeof productRow>,
  ) => {
    h.prisma.dataProduct.findFirst.mockResolvedValue(row);
    jest.spyOn(h.service, 'recomputeHealth').mockResolvedValue();
    jest.spyOn(h.service, 'get').mockResolvedValue({ id: row.id } as never);
  };

  describe('drafts', () => {
    it('counts the tables a first draft plans to read, once each', () => {
      const draft = (inputs: string[]) => ({ inputs });
      expect(
        countInputs(
          ['a', null],
          [
            { backingAssetId: 'port-1', draft: draft(['a', 'not-yet-live']) },
            { backingAssetId: null, draft: draft(['a', 'b']) },
          ],
        ),
      ).toBe(2);
    });

    const body = {
      spec: { tables: [], joins: [], groups: [] },
      sql: `SELECT 'erp.public.invoices' AS note, id FROM erp.public.orders`,
      sqlEdited: true,
      baseVersion: 4,
    };

    it('hand-written SQL decides the inputs, not what a string mentions', async () => {
      const h = createHarness();
      open(h, productRow());
      const saved = await h.service.saveDraft('dp-1', 'port-1', body);
      expect(saved.version).toBe(5);
      expect(saved.inputs.map((i) => i.assetId)).toEqual(['asset-orders']);
      expect(h.tx.dataProductOutputPort.updateMany).toHaveBeenCalledWith({
        where: { id: 'port-1', draftVersion: 4 },
        data: expect.objectContaining({ draftVersion: 5 }),
      });
      // Nobody is asked while someone is still drawing.
      expect(h.consents.record).toHaveBeenCalledWith(
        expect.anything(),
        ['asset-orders'],
        person,
      );
    });

    it('refuses to write over a draft someone else saved', async () => {
      const h = createHarness();
      open(h, productRow());
      h.tx.dataProductOutputPort.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        h.service.saveDraft('dp-1', 'port-1', body as never),
      ).rejects.toMatchObject({ response: { code: 'DRAFT_CHANGED' } });
      expect(h.consents.record).not.toHaveBeenCalled();
    });

    it('is closed to people outside the team', async () => {
      const h = createHarness({ capabilities: ['data_product.view'] });
      open(
        h,
        productRow({}, { ownerUserRef: 'user:bob', owningGroupId: 'grp-x' }),
      );
      await expect(
        h.service.saveDraft('dp-1', 'port-1', body as never),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('publishing a draft', () => {
    it('goes live when no owner has to be asked, and releases 1.0.0', async () => {
      const h = createHarness();
      open(h, productRow());
      const result = await h.service.publishPort(principal, 'dp-1', 'port-1');
      expect(result).toMatchObject({ published: true, waitingFor: [] });
      expect(h.tx.dataProductOutputPort.updateMany).toHaveBeenCalledWith({
        where: { id: 'port-1', backingAssetId: null },
        data: expect.objectContaining({
          inputs: ['asset-orders'],
          sqlDefinition: 'SELECT id FROM erp.public.orders',
        }),
      });
      expect(h.tx.dataProduct.update).toHaveBeenCalledWith({
        where: { id: 'dp-1' },
        data: expect.objectContaining({
          lifecycleStatus: 'active',
          currentVersion: '1.0.0',
        }),
      });
    });

    it('asks the owners instead, and leaves the port a draft', async () => {
      const h = createHarness({ consents: { 'asset-orders': 'pending' } });
      open(h, productRow());
      const result = await h.service.publishPort(principal, 'dp-1', 'port-1');
      expect(result).toMatchObject({
        published: false,
        waitingFor: ['erp.public.orders'],
      });
      expect(h.consents.record).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'dp-1' }),
        ['asset-orders'],
        person,
        { ask: true },
      );
      expect(h.tx.asset.create).not.toHaveBeenCalled();
    });

    it('a change to a live port waits too: readers keep the version they have', async () => {
      const h = createHarness({ consents: { 'asset-invoices': 'pending' } });
      h.runs.describe.mockResolvedValue({
        description: {
          columns: [{ name: 'id', type: 'INTEGER' }],
          tables: ['erp.public.invoices'],
          lineage: [],
        },
      });
      open(
        h,
        productRow(
          {
            backingAssetId: 'backing-1',
            sqlDefinition: 'SELECT id FROM erp.public.orders',
            inputs: ['asset-orders'],
            draft: {
              spec: { tables: [], joins: [], groups: [] },
              sql: 'SELECT id FROM erp.public.invoices',
              sqlEdited: true,
              inputs: ['asset-invoices'],
            },
          },
          { lifecycleStatus: 'active', currentVersion: '1.0.0' },
        ),
      );
      const result = await h.service.publishPort(principal, 'dp-1', 'port-1');
      expect(result.published).toBe(false);
      expect(h.tx.dataProductOutputPort.update).not.toHaveBeenCalled();
    });

    it('refuses an input its owner said no to', async () => {
      const h = createHarness({ consents: { 'asset-orders': 'rejected' } });
      open(h, productRow());
      await expect(
        h.service.publishPort(principal, 'dp-1', 'port-1'),
      ).rejects.toMatchObject({
        response: { problems: [expect.stringMatching(/does not allow/)] },
      });
    });

    it('needs a claiming team, and something to publish', async () => {
      const h = createHarness();
      open(h, productRow({}, { lifecycleStatus: 'proposed' }));
      await expect(
        h.service.publishPort(principal, 'dp-1', 'port-1'),
      ).rejects.toThrow(/claim/);
      open(h, productRow({ draft: null }));
      await expect(
        h.service.publishPort(principal, 'dp-1', 'port-1'),
      ).rejects.toThrow(/no SQL/);
    });
  });

  describe('versions', () => {
    const ORDERS = 'SELECT id FROM erp.public.orders';
    const OLDER = 'SELECT id AS order_id FROM erp.public.orders';
    const version = (
      id: string,
      number: string,
      sql: string | null,
      over: Record<string, unknown> = {},
    ) => ({
      id,
      dataProductId: 'dp-1',
      version: number,
      status: 'retired',
      mainSince: new Date('2026-12-01T00:00:00Z'),
      mainUntil: new Date('2026-12-02T00:00:00Z'),
      changeSummary: '',
      portsSnapshot: {
        outputPorts: [
          {
            id: 'port-1',
            portName: 'main',
            displayName: 'Main',
            description: '',
            portType: 'live_sql',
            revision: 1,
            ...(sql === null ? {} : { sql }),
            columns: [{ name: 'id', type: 'INTEGER' }],
            inputs: ['asset-orders'],
          },
        ],
      },
      ...over,
    });
    const main = version('v-2', '1.1.0', ORDERS, {
      status: 'served',
      mainUntil: null,
    });
    const livePort = (sql = `${ORDERS} WHERE id > 1`) => ({
      backingAssetId: 'backing-1',
      sqlDefinition: ORDERS,
      columns: [{ name: 'id', type: 'INTEGER' }],
      inputs: ['asset-orders'],
      versionId: null,
      draft: {
        spec: { tables: [], joins: [], groups: [] },
        sql,
        sqlEdited: true,
        inputs: ['asset-orders'],
      },
    });
    const liveRow = { lifecycleStatus: 'active', currentVersion: '1.1.0' };
    const setup = (port = livePort()) => {
      const h = createHarness({
        versions: [version('v-1', '1.0.0', OLDER), main],
      });
      open(h, productRow(port, liveRow));
      jest
        .spyOn(h.service, 'exportOdps')
        .mockResolvedValue({ manifest: {} } as never);
      return h;
    };

    it('retires the version it replaces unless told otherwise', async () => {
      const h = setup();
      await h.service.publishVersion(principal, 'dp-1', {
        changeSummary: 'Only real orders',
      });
      expect(h.tx.dataProductVersion.update).toHaveBeenCalledWith({
        where: { id: 'v-2' },
        data: { status: 'retired', mainUntil: expect.any(Date) },
      });
      expect(h.tx.dataProductVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          version: '1.2.0',
          status: 'served',
          changeSummary: 'Only real orders',
          portsSnapshot: {
            outputPorts: [
              expect.objectContaining({
                id: 'port-1',
                sql: `${ORDERS} WHERE id > 1`,
              }),
            ],
          },
        }),
      });
      // Readers keep their table; nothing new appears next to it.
      expect(h.tx.asset.create).not.toHaveBeenCalled();
      expect(h.tx.dataProduct.update).toHaveBeenCalledWith({
        where: { id: 'dp-1' },
        data: expect.objectContaining({ currentVersion: '1.2.0' }),
      });
    });

    it('makes it a major version when a column goes away', async () => {
      const h = setup();
      h.runs.describe.mockResolvedValue({
        description: {
          columns: [{ name: 'order_id', type: 'INTEGER' }],
          tables: ['erp.public.orders'],
          lineage: [],
        },
      });
      await h.service.publishVersion(principal, 'dp-1', { bump: 'patch' });
      expect(h.tx.dataProductVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ version: '2.0.0' }),
      });
    });

    it('keeps the old version at its own address, masked as before', async () => {
      const h = setup();
      h.tx.governanceRole.findMany.mockResolvedValue([
        { role: 'OWNER', principalRef: 'user:alice', assignedBy: null },
      ]);
      h.tx.assetColumnAnnotation.findMany.mockResolvedValue([
        { assetId: 'backing-1', columnName: 'id', masked: true },
      ]);
      h.tx.assetRowPolicy.findUnique.mockResolvedValue({
        assetId: 'backing-1',
        updatedBy: 'user:alice',
        rules: [{ principalRef: 'group:eu', conditions: [] }],
      });
      await h.service.publishVersion(principal, 'dp-1', { previous: 'keep' });
      expect(h.tx.dataProductOutputPort.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          portName: 'main_v1_1_0',
          versionId: 'v-2',
          // What readers had, not what is published now.
          sqlDefinition: ORDERS,
        }),
      });
      expect(h.tx.dataProductVersion.update).toHaveBeenCalledWith({
        where: { id: 'v-2' },
        data: { status: 'served', mainUntil: expect.any(Date) },
      });
      const kept = (
        h.tx.asset.create.mock.calls as unknown as [{ data: { id: string } }][]
      )[0][0].data.id;
      expect(h.tx.assetColumnAnnotation.createMany).toHaveBeenCalledWith({
        data: [{ assetId: kept, columnName: 'id', masked: true }],
      });
      expect(h.tx.assetRowRule.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ assetId: kept, principalRef: 'group:eu' }),
        ],
      });
    });

    it('publishes next to the main version without touching it', async () => {
      const h = setup();
      await h.service.publishVersion(principal, 'dp-1', { makeMain: false });
      expect(h.tx.dataProductOutputPort.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          portName: 'main_v1_2_0',
          versionId: 'v-new',
          sqlDefinition: `${ORDERS} WHERE id > 1`,
        }),
      });
      expect(h.tx.dataProductOutputPort.update).not.toHaveBeenCalled();
      expect(h.tx.dataProductVersion.update).not.toHaveBeenCalled();
      const [{ data }] = (
        h.tx.dataProduct.update.mock.calls as unknown as [
          { data: Record<string, unknown> },
        ][]
      )[0];
      expect(data).not.toHaveProperty('currentVersion');
    });

    it('has nothing to publish while the drafts are what readers have', async () => {
      const h = setup(livePort(` ${ORDERS};`));
      await expect(
        h.service.publishVersion(principal, 'dp-1', {}),
      ).rejects.toThrow(/Nothing changed/);
    });

    it('brings an earlier version back under its own number', async () => {
      const h = setup();
      await h.service.makeMainVersion(principal, 'dp-1', 'v-1', {});
      expect(h.tx.dataProductVersion.create).not.toHaveBeenCalled();
      expect(h.tx.dataProductVersion.update).toHaveBeenCalledWith({
        where: { id: 'v-1' },
        data: {
          status: 'served',
          mainSince: expect.any(Date),
          mainUntil: null,
        },
      });
      const [{ data }] = (
        h.tx.dataProductOutputPort.update.mock.calls as unknown as [
          { data: Record<string, unknown> },
        ][]
      )[0];
      expect(data.sqlDefinition).toBe(OLDER);
      // The unpublished work on the canvas stays.
      expect(data).not.toHaveProperty('draft');
      expect(h.tx.dataProduct.update).toHaveBeenCalledWith({
        where: { id: 'dp-1' },
        data: expect.objectContaining({ currentVersion: '1.0.0' }),
      });
    });

    it('cannot bring back a version whose SQL was not kept', async () => {
      const h = createHarness({
        versions: [version('v-1', '1.0.0', null), main],
      });
      open(h, productRow(livePort(), liveRow));
      await expect(
        h.service.makeMainVersion(principal, 'dp-1', 'v-1', {}),
      ).rejects.toThrow(/was not kept/);
    });

    it('asks again when an owner has closed a table since', async () => {
      const h = createHarness({
        consents: { 'asset-orders': 'pending' },
        versions: [version('v-1', '1.0.0', OLDER), main],
      });
      open(h, productRow(livePort(), liveRow));
      await expect(
        h.service.serveVersion(principal, 'dp-1', 'v-1'),
      ).rejects.toThrow(/owner has to agree first: erp.public.orders/);
      expect(h.tx.asset.create).not.toHaveBeenCalled();
    });

    it('hides on a version that comes back what the port hides by now', async () => {
      const h = createHarness({
        versions: [version('v-1', '1.0.0', OLDER), main],
      });
      const row = productRow(livePort(), liveRow);
      open(h, {
        ...row,
        outputPorts: [
          ...row.outputPorts,
          {
            ...row.outputPorts[0],
            id: 'kept-1',
            portName: 'main_v1_0_0',
            backingAssetId: 'backing-kept',
            versionId: 'v-1',
          },
        ],
      } as never);
      const hide = (columnName: string, access: string) => ({
        columnName,
        access,
      });
      h.tx.assetColumnAnnotation.findMany
        .mockResolvedValueOnce([
          { assetId: 'backing-1', ...hide('id', 'hide') },
          { assetId: 'backing-1', ...hide('mail', 'mask') },
        ])
        .mockResolvedValueOnce([
          { assetId: 'backing-kept', ...hide('mail', 'hide') },
        ]);
      await h.service.serveVersion(principal, 'dp-1', 'v-1');
      expect(h.tx.assetColumnAnnotation.createMany).toHaveBeenCalledWith({
        // `mail` is hidden on the version already: a mask would show more.
        data: [{ assetId: 'backing-kept', ...hide('id', 'hide') }],
      });
      expect(h.tx.asset.create).not.toHaveBeenCalled();
    });

    it('never retires the main version, and closes the address of another', async () => {
      const h = createHarness({
        versions: [version('v-1', '1.0.0', OLDER, { status: 'served' }), main],
      });
      const row = productRow(livePort(), liveRow);
      open(h, {
        ...row,
        outputPorts: [
          ...row.outputPorts,
          {
            ...row.outputPorts[0],
            id: 'kept-1',
            portName: 'main_v1_0_0',
            backingAssetId: 'backing-kept',
            versionId: 'v-1',
          },
        ],
      } as never);
      await expect(h.service.retireVersion('dp-1', 'v-2')).rejects.toThrow(
        /main version/,
      );
      await h.service.retireVersion('dp-1', 'v-1');
      expect(h.tx.asset.update).toHaveBeenCalledWith({
        where: { id: 'backing-kept' },
        data: {
          metadata: expect.objectContaining({ retired_version: '1.0.0' }),
        },
      });
      expect(h.tx.dataProductVersion.update).toHaveBeenCalledWith({
        where: { id: 'v-1' },
        data: { status: 'retired' },
      });
    });

    it('is closed to people outside the team', async () => {
      const h = createHarness({
        capabilities: ['data_product.view'],
        versions: [main],
      });
      open(
        h,
        productRow(livePort(), {
          ...liveRow,
          ownerUserRef: 'user:bob',
          owningGroupId: 'grp-x',
        }),
      );
      await expect(h.service.retireVersion('dp-1', 'v-2')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(h.service.nextVersion('dp-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('tells what publishing would change', async () => {
      const h = setup();
      const next = await h.service.nextVersion('dp-1');
      expect(next).toMatchObject({
        version: '1.2.0',
        bump: 'minor',
        breaking: false,
        ports: [{ portName: 'main', isNew: false, waitingFor: [] }],
      });
    });
  });

  describe('domains', () => {
    it('links the domains in the order picked, apart from its glossary terms', async () => {
      const h = createHarness();
      open(h, productRow());
      await h.service.create(principal, {
        name: 'Churn',
        domainIds: ['dom-service', 'dom-sales'],
        glossaryTermIds: ['term-churn', 'dom-sales'],
        owningGroupId: 'grp-data',
      });
      expect(h.tx.dataProductGlossaryTerm.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            glossaryTermId: 'dom-service',
            role: 'domain',
            position: 0,
          }),
          expect.objectContaining({
            glossaryTermId: 'dom-sales',
            role: 'domain',
            position: 1,
          }),
          expect.objectContaining({
            glossaryTermId: 'term-churn',
            role: 'term',
          }),
        ],
      });
    });

    it('changing only the glossary terms keeps the domains', async () => {
      const h = createHarness();
      open(h, productRow());
      h.prisma.dataProductGlossaryTerm.findMany.mockResolvedValue([
        { role: 'domain', glossaryTerm: DOMAIN },
      ]);
      await h.service.update('dp-1', { glossaryTermIds: ['term-churn'] });
      expect(h.tx.dataProductGlossaryTerm.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            glossaryTermId: DOMAIN.id,
            role: 'domain',
          }),
          expect.objectContaining({
            glossaryTermId: 'term-churn',
            role: 'term',
          }),
        ],
      });
    });

    it('a publisher starts one as a draft; only an approver starts it approved', async () => {
      const publisher = createHarness({
        capabilities: ['data_product.view', 'data_product.publish'],
      });
      await publisher.service.createDomain('Customer service');
      expect(publisher.domains.ensure).toHaveBeenCalledWith(
        'Customer service',
        { actor: 'user:alice', approved: false },
      );
      const approver = createHarness({
        capabilities: ['glossary.edit', 'glossary.approve'],
      });
      await approver.service.createDomain('Customer service');
      expect(approver.domains.ensure).toHaveBeenCalledWith('Customer service', {
        actor: 'user:alice',
        approved: true,
      });
    });

    it('someone who only looks at Data Products cannot start one', async () => {
      const h = createHarness({ capabilities: ['data_product.view'] });
      await expect(h.service.createDomain('Mine')).rejects.toThrow(
        ForbiddenException,
      );
      // Naming one that exists is fine.
      await expect(h.service.domainIdsFor(['sales'])).resolves.toEqual([
        DOMAIN.id,
      ]);
      await expect(h.service.domainIdsFor(['Mine'])).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('retired products', () => {
    it('are left out of the list unless asked for', async () => {
      const h = createHarness();
      const where = () =>
        (
          h.prisma.dataProduct.findMany.mock.calls.at(-1) as unknown as [
            { where: Record<string, unknown> },
          ]
        )[0].where;
      await h.service.list();
      expect(where().lifecycleStatus).toEqual({ not: 'retired' });
      await h.service.list({ lifecycle: 'retired' });
      expect(where().lifecycleStatus).toBe('retired');
      await h.service.list({ domain: 'sales,service' });
      expect(where().AND).toEqual([
        {
          glossaryTerms: {
            some: {
              role: 'domain',
              glossaryTerm: {
                OR: [
                  { id: { in: ['sales', 'service'] } },
                  { key: { in: ['sales', 'service'] } },
                ],
              },
            },
          },
        },
      ]);
    });
  });

  describe('proposals', () => {
    it('anyone who sees Data Products may propose one, without a team', async () => {
      const h = createHarness({ capabilities: ['data_product.view'] });
      open(h, productRow());
      await h.service.create(principal, {
        name: 'Churn',
        domainIds: ['dom-sales'],
        initialPort: { sqlDefinition: 'SELECT id FROM erp.public.orders' },
      });
      expect(h.tx.dataProduct.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          lifecycleStatus: 'proposed',
          owningGroupId: null,
        }),
      });
      expect(h.tx.asset.create).not.toHaveBeenCalled();
      // No team yet: owners are not bothered.
      expect(h.consents.record).not.toHaveBeenCalled();
      expect(h.recordedEvents.map((e) => e.type)).toContain(
        'data_product.proposed',
      );
    });

    it('a claim makes the claimer the owner and tells the proposer', async () => {
      const h = createHarness();
      open(
        h,
        productRow(
          { owningGroupId: null },
          {
            lifecycleStatus: 'proposed',
            owningGroupId: null,
            ownerUserRef: 'user:zoe',
          },
        ),
      );
      await h.service.claim('dp-1', { owningGroupId: 'grp-data' });
      expect(h.tx.dataProduct.updateMany).toHaveBeenCalledWith({
        where: { id: 'dp-1', lifecycleStatus: 'proposed' },
        data: expect.objectContaining({
          lifecycleStatus: 'draft',
          owningGroupId: 'grp-data',
          ownerUserRef: 'user:alice',
        }),
      });
      expect(h.notifier.dataProductClaimed).toHaveBeenCalledWith(
        expect.objectContaining({ proposerRef: 'user:zoe' }),
      );
    });

    it('two teams claim at once: the second one is told', async () => {
      const h = createHarness();
      open(h, productRow({}, { lifecycleStatus: 'proposed' }));
      h.tx.dataProduct.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        h.service.claim('dp-1', { owningGroupId: 'grp-data' }),
      ).rejects.toThrow(/not a proposal anymore/);
      expect(h.notifier.dataProductClaimed).not.toHaveBeenCalled();
    });

    it('is not for people without the publisher role, or for other groups', async () => {
      const viewer = createHarness({ capabilities: ['data_product.view'] });
      open(viewer, productRow({}, { lifecycleStatus: 'proposed' }));
      await expect(
        viewer.service.claim('dp-1', { owningGroupId: 'grp-data' }),
      ).rejects.toThrow(ForbiddenException);
      const h = createHarness();
      open(h, productRow({}, { lifecycleStatus: 'proposed' }));
      await expect(
        h.service.claim('dp-1', { owningGroupId: 'grp-other' }),
      ).rejects.toThrow(/group you belong to/);
    });
  });

  describe('standards', () => {
    it('exports only published ports, as valid ODPS', async () => {
      const h = createHarness();
      const port = {
        id: 'port-1',
        portName: 'main',
        displayName: 'Main',
        description: '',
        revision: 2,
        backingAssetId: 'backing-1',
        sqlDefinition: 'SELECT 1',
        sampleQueries: [],
        context: {},
        inputs: [
          { id: 'ip-1', assetId: 'asset-orders', sqlName: 'erp.public.orders' },
        ],
        draft: null,
      };
      jest.spyOn(h.service, 'get').mockResolvedValue({
        id: 'dp-1',
        slug: 'eu_commercial',
        name: 'EU Commercial',
        domains: [{ id: 'dom-sales', key: 'sales', term: 'Sales' }],
        lifecycleStatus: 'active',
        badge: 'none',
        healthStatus: 'healthy',
        currentVersion: '1.1.0',
        description: '',
        intendedAudience: '',
        slaMetadata: {},
        context: {},
        tags: [],
        owner: { ref: 'user:alice', name: 'Alice' },
        stewards: [],
        outputPorts: [
          port,
          { ...port, id: 'p2', portName: 'wip', backingAssetId: null },
        ],
      } as never);
      const { manifest } = await h.service.exportOdps('dp-1');
      expect(validateOdps(manifest)).toEqual([]);
      expect(manifest.outputPorts).toEqual([
        expect.objectContaining({
          name: 'main',
          version: '1.2.0',
          contractId: 'asset:backing-1',
          inputContracts: [{ id: 'asset:asset-orders', version: '1.2.0' }],
        }),
      ]);
      const bundle = await h.service.exportBundle('dp-1');
      expect(bundle.fileName).toBe('eu_commercial.zip');
      const names = bundle.content.toString('latin1');
      expect(names).toContain('product.odps.yaml');
      expect(names).toContain('contracts/main.odcs.yaml');
      expect(names).not.toContain('contracts/wip.odcs.yaml');
    });

    it('refuses to import a document the official schema rejects', async () => {
      const h = createHarness();
      h.prisma.dataProduct.findUnique.mockResolvedValue(null);
      const result = await h.service.importOdps(principal, {
        yaml: 'apiVersion: v1.1.0\nkind: DataProduct\nid: p\nname: Sales\ndomain: sales\nstatus: active\nteam:\n  - username: olga\n',
        owningGroupId: 'grp-data',
        dryRun: false,
      });
      expect(result.valid).toBe(false);
      expect(result.problems.join()).toMatch(/Not valid ODPS: team/);
      expect(h.tx.dataProduct.create).not.toHaveBeenCalled();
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
