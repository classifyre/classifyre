import {
  DataProductResolver,
  collectLeafSources,
  governedTableSql,
} from './data-product-resolver';

describe('DataProductResolver', () => {
  function setup(opts: {
    ports: Record<string, any>;
    groupCatalogTables?: Record<string, any[]>;
    connectionScope?: any;
  }) {
    const prisma = {
      dataProductOutputPort: {
        findUnique: jest.fn(
          ({ where }: { where: { backingAssetId: string } }) =>
            Promise.resolve(opts.ports[where.backingAssetId] ?? null),
        ),
        update: jest.fn(() => Promise.resolve({})),
      },
      dataProductInputPort: {
        update: jest.fn(() => Promise.resolve({})),
      },
    };
    const catalog = {
      catalog: jest.fn((principal: { person?: { actorRef: string } }) => {
        const groupId = principal.person?.actorRef.replace(/^group:/, '') ?? '';
        const tables = opts.groupCatalogTables?.[groupId] ?? [];
        return Promise.resolve({
          canQueryAll: false,
          limits: { maxRows: 1000, timeoutSeconds: 60, exportMaxRows: 10000 },
          sources: tables.length
            ? [
                {
                  id: 'src-erp',
                  name: 'ERP',
                  sqlName: 'erp',
                  type: 'POSTGRESQL',
                  tables,
                },
              ]
            : [],
        });
      }),
    };
    const actors = { workspaceId: () => 'ws-1' };
    const identity = {
      groupAccessIn: jest.fn((groupId: string) =>
        opts.groupCatalogTables?.[groupId]
          ? Promise.resolve({
              lineage: [groupId],
              capabilities: new Set(['data.query']),
              resourceGrants: {},
            })
          : Promise.resolve(null),
      ),
    };
    const cls = opts.connectionScope
      ? {
          isActive: () => true,
          get: () => opts.connectionScope,
        }
      : undefined;

    const resolver = new DataProductResolver(
      prisma as never,
      catalog as never,
      actors as never,
      identity as never,
      cls as never,
    );
    return { resolver, prisma };
  }

  const ordersTable = {
    assetId: 'asset-orders',
    sourceId: 'src-erp',
    name: 'orders',
    schema: 'public',
    table: 'orders',
    sqlName: 'erp.public.orders',
    canQuery: true,
    location: {
      kind: 'catalog',
      database: 'erp',
      schema: 'public',
      table: 'orders',
    },
    masks: [{ column: 'email', action: 'mask', mask: 'hash' }],
  };

  it('expands a governed_table Output Port with deterministic SQL projection and prehashed tracking', async () => {
    const { resolver } = setup({
      ports: {
        'backing-1': {
          id: 'port-1',
          portName: 'orders',
          portType: 'governed_table',
          backingAssetId: 'backing-1',
          owningGroupId: 'grp-fin',
          sqlDefinition: null,
          selectedColumns: ['id', 'email'],
          inputs: ['asset-orders'],
          columns: [
            {
              name: 'id',
              type: 'INT',
              upstreams: [{ assetId: 'asset-orders', column: 'id' }],
              traced: true,
            },
            {
              name: 'email',
              type: 'VARCHAR',
              upstreams: [{ assetId: 'asset-orders', column: 'email' }],
              traced: true,
            },
          ],
          runtimeStatus: 'ok',
          unavailableAt: null,
          dataProduct: {
            id: 'dp-1',
            slug: 'eu_commercial',
            name: 'EU Commercial',
            lifecycleStatus: 'active',
          },
          inputPorts: [
            {
              id: 'ip-1',
              inputKind: 'catalog_asset',
              sourceAssetId: 'asset-orders',
              upstreamOutputPortId: null,
              isBlocked: false,
              owningGroupHasAccess: true,
            },
          ],
          backingAsset: { name: 'orders', governance: { status: 'ACTIVE' } },
        },
      },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });

    const result = await resolver.resolve(['backing-1']);
    expect('ports' in result).toBe(true);
    if ('ports' in result) {
      expect(result.ports[0].sqlName).toBe('products.eu_commercial.orders');
      expect(result.ports[0].sql).toBe(
        'SELECT "id", "email" FROM erp.public.orders',
      );
      expect(result.ports[0].prehashed).toEqual(['email']);
      expect(collectLeafSources(result.ports).size).toBe(1);
    }
  });

  it('fails closed immediately when an upstream owner blocks an Input Port', async () => {
    const { resolver } = setup({
      ports: {
        'backing-1': {
          id: 'port-1',
          portName: 'orders',
          portType: 'live_sql',
          backingAssetId: 'backing-1',
          owningGroupId: 'grp-fin',
          sqlDefinition: 'SELECT id FROM erp.public.orders',
          selectedColumns: [],
          inputs: ['asset-orders'],
          columns: [],
          runtimeStatus: 'blocked',
          unavailableAt: null,
          dataProduct: {
            id: 'dp-1',
            slug: 'eu_commercial',
            name: 'EU Commercial',
            lifecycleStatus: 'active',
          },
          inputPorts: [
            {
              id: 'ip-1',
              inputKind: 'catalog_asset',
              sourceAssetId: 'asset-orders',
              upstreamOutputPortId: null,
              isBlocked: true,
              owningGroupHasAccess: true,
            },
          ],
          backingAsset: { name: 'orders', governance: { status: 'ACTIVE' } },
        },
      },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });

    const result = await resolver.resolve(['backing-1']);
    expect(result).toEqual({
      refused: {
        code: 'output_port_blocked',
        message:
          'products.eu_commercial.orders is blocked by an owner of one of its Input Ports.',
      },
    });
  });

  it('fails closed and notifies once when the owning group loses access to an Input Port', async () => {
    const { resolver, prisma } = setup({
      ports: {
        'backing-1': {
          id: 'port-1',
          portName: 'orders',
          portType: 'live_sql',
          backingAssetId: 'backing-1',
          owningGroupId: 'grp-fin',
          sqlDefinition: 'SELECT id FROM erp.public.orders',
          selectedColumns: [],
          inputs: ['asset-orders'],
          columns: [],
          runtimeStatus: 'ok',
          unavailableAt: null,
          dataProduct: {
            id: 'dp-1',
            slug: 'eu_commercial',
            name: 'EU Commercial',
            lifecycleStatus: 'active',
          },
          inputPorts: [
            {
              id: 'ip-1',
              inputKind: 'catalog_asset',
              sourceAssetId: 'asset-orders',
              upstreamOutputPortId: null,
              isBlocked: false,
              owningGroupHasAccess: true,
            },
          ],
          backingAsset: { name: 'orders', governance: { status: 'ACTIVE' } },
        },
      },
      groupCatalogTables: {
        'grp-fin': [{ ...ordersTable, canQuery: false }],
      },
    });

    const listener = jest.fn();
    resolver.onUnavailable(listener);

    const result = await resolver.resolve(['backing-1']);
    expect('refused' in result && result.refused.code).toBe(
      'output_port_inputs_unavailable',
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(prisma.dataProductOutputPort.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'port-1' },
        data: expect.objectContaining({ runtimeStatus: 'unavailable' }),
      }),
    );
  });

  it('fails closed when a product-level asset block exists even if inputPort.isBlocked is false', async () => {
    const { resolver } = setup({
      ports: {
        'backing-2': {
          id: 'port-2',
          portName: 'orders_copy',
          portType: 'live_sql',
          backingAssetId: 'backing-2',
          owningGroupId: 'grp-fin',
          sqlDefinition: 'SELECT id FROM erp.public.orders',
          selectedColumns: [],
          inputs: ['asset-orders'],
          columns: [],
          runtimeStatus: 'ok',
          unavailableAt: null,
          dataProduct: {
            id: 'dp-1',
            slug: 'eu_commercial',
            name: 'EU Commercial',
            lifecycleStatus: 'active',
            blocks: [{ scopeType: 'asset', scopeId: 'asset-orders' }],
          },
          inputPorts: [
            {
              id: 'ip-2',
              inputKind: 'catalog_asset',
              sourceAssetId: 'asset-orders',
              upstreamOutputPortId: null,
              isBlocked: false,
              owningGroupHasAccess: true,
              sourceAsset: { sourceId: 'src-erp' },
            },
          ],
          backingAsset: {
            name: 'orders_copy',
            governance: { status: 'ACTIVE' },
          },
        },
      },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });

    const result = await resolver.resolve(['backing-2']);
    expect('refused' in result && result.refused.code).toBe(
      'output_port_blocked',
    );
  });

  it('fails closed when a product-level source block covers a newly added table from that source', async () => {
    const { resolver } = setup({
      ports: {
        'backing-3': {
          id: 'port-3',
          portName: 'erp_orders',
          portType: 'live_sql',
          backingAssetId: 'backing-3',
          owningGroupId: 'grp-fin',
          sqlDefinition: 'SELECT id FROM erp.public.orders',
          selectedColumns: [],
          inputs: ['asset-orders'],
          columns: [],
          runtimeStatus: 'ok',
          unavailableAt: null,
          dataProduct: {
            id: 'dp-1',
            slug: 'eu_commercial',
            name: 'EU Commercial',
            lifecycleStatus: 'active',
            blocks: [{ scopeType: 'source', scopeId: 'src-erp' }],
          },
          inputPorts: [
            {
              id: 'ip-3',
              inputKind: 'catalog_asset',
              sourceAssetId: 'asset-orders',
              upstreamOutputPortId: null,
              isBlocked: false,
              owningGroupHasAccess: true,
              sourceAsset: { sourceId: 'src-erp' },
            },
          ],
          backingAsset: {
            name: 'erp_orders',
            governance: { status: 'ACTIVE' },
          },
        },
      },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });

    const result = await resolver.resolve(['backing-3']);
    expect('refused' in result && result.refused.code).toBe(
      'output_port_blocked',
    );
  });

  it('builds safe double-quoted SQL for governedTableSql', () => {
    expect(
      governedTableSql('erp.public.orders', [], ['id', 'order "date"']),
    ).toBe('SELECT "id", "order ""date""" FROM erp.public.orders');
  });
});
