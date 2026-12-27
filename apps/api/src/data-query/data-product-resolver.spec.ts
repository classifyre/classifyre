import type { DataPrincipal } from './data-principal';
import {
  DataProductResolver,
  collectLeafSources,
  arrivingMasks,
  premaskedColumns,
  withoutRepeatedMasks,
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
      catalog: jest.fn((principal: DataPrincipal) => {
        const groupId = principal.person?.actorRef.replace(/^group:/, '') ?? '';
        const granted = principal.resourceGrants('data.query').assetIds;
        const tables = (opts.groupCatalogTables?.[groupId] ?? []).map((t) => ({
          ...t,
          canQuery: t.canQuery || granted.includes(t.assetId),
        }));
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

  it('expands an Output Port and tracks columns that arrive hashed', async () => {
    const { resolver } = setup({
      ports: {
        'backing-1': {
          id: 'port-1',
          portName: 'orders',
          portType: 'live_sql',
          backingAssetId: 'backing-1',
          owningGroupId: 'grp-fin',
          sqlDefinition: 'SELECT id, email FROM erp.public.orders',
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
        'SELECT id, email FROM erp.public.orders',
      );
      expect(result.ports[0].premasked).toEqual([
        { column: 'email', mask: 'hash' },
      ]);
      expect(collectLeafSources(result.ports).size).toBe(1);
    }
  });

  it('keeps an external port paused until a scan finds its table right again', async () => {
    const externalPort = (unavailableAt: Date | null) => ({
      id: 'port-1',
      portName: 'orders',
      portType: 'external_table',
      backingAssetId: 'backing-1',
      owningGroupId: 'grp-fin',
      sqlDefinition: 'SELECT "id" FROM erp.public.orders',
      inputs: ['asset-orders'],
      columns: [
        {
          name: 'id',
          type: 'INT',
          upstreams: [{ assetId: 'asset-orders', column: 'id' }],
          traced: true,
        },
      ],
      runtimeStatus: unavailableAt ? 'unavailable' : 'ok',
      unavailableAt,
      unavailableWhy: unavailableAt
        ? 'erp.public.orders no longer has "total".'
        : null,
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
    });
    const paused = setup({
      ports: { 'backing-1': externalPort(new Date()) },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });
    const result = await paused.resolver.resolve(['backing-1']);
    expect(result).toMatchObject({
      refused: {
        code: 'output_port_inputs_unavailable',
        message: expect.stringContaining('no longer has "total"'),
      },
    });
    // A read does not clear it: only the check after a scan does.
    expect(paused.prisma.dataProductOutputPort.update).not.toHaveBeenCalled();

    const fine = setup({
      ports: { 'backing-1': externalPort(null) },
      groupCatalogTables: { 'grp-fin': [ordersTable] },
    });
    expect('ports' in (await fine.resolver.resolve(['backing-1']))).toBe(true);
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

  describe('consent', () => {
    const port = (id: string, productId: string, consents: string[]) => ({
      id,
      portName: id,
      portType: 'live_sql',
      backingAssetId: `backing-${id}`,
      owningGroupId: 'grp-fin',
      sqlDefinition: 'SELECT id FROM erp.public.orders',
      inputs: ['asset-orders'],
      columns: [],
      runtimeStatus: 'ok',
      unavailableAt: null,
      dataProduct: {
        id: productId,
        slug: productId,
        name: productId,
        lifecycleStatus: 'active',
        blocks: [] as { scopeType: string; scopeId: string }[],
        inputConsents: consents.map((assetId) => ({
          assetId,
          status: 'approved',
          decidedAt: null as Date | null,
        })),
      },
      inputPorts: [],
      backingAsset: { name: id, governance: { status: 'ACTIVE' } },
    });
    const locked = { 'grp-fin': [{ ...ordersTable, canQuery: false }] };

    it('opens a table its owner agreed to, for that product only', async () => {
      const { resolver } = setup({
        ports: {
          'backing-a': port('a', 'dp-a', ['asset-orders']),
          'backing-b': port('b', 'dp-b', []),
        },
        groupCatalogTables: locked,
      });
      const first = await resolver.resolve(['backing-a']);
      expect('ports' in first).toBe(true);
      if ('ports' in first) {
        // Read as an ordinary Data reader: the masks stay on.
        expect(first.ports[0].inputs[0].table.masks).toHaveLength(1);
      }
      const both = await resolver.resolve(['backing-a', 'backing-b']);
      expect('refused' in both && both.refused.code).toBe(
        'output_port_inputs_unavailable',
      );
    });

    it.each(['rejected', 'pending'])(
      'stops reading after an owner said no, also while asked again (%s)',
      async (status) => {
        const refused = port('a', 'dp-a', ['asset-orders']);
        refused.dataProduct.inputConsents[0].status = status;
        refused.dataProduct.inputConsents[0].decidedAt = new Date();
        const { resolver } = setup({
          ports: { 'backing-a': refused },
          // The team could read the table on its own: the answer still holds.
          groupCatalogTables: { 'grp-fin': [ordersTable] },
        });
        const result = await resolver.resolve(['backing-a']);
        expect('refused' in result && result.refused.code).toBe(
          'output_port_consent_refused',
        );
      },
    );

    it('keeps a live port running while a table that became governed is first asked about', async () => {
      const asked = port('a', 'dp-a', ['asset-orders']);
      asked.dataProduct.inputConsents[0].status = 'pending';
      const { resolver } = setup({
        ports: { 'backing-a': asked },
        groupCatalogTables: { 'grp-fin': [ordersTable] },
      });
      expect('ports' in (await resolver.resolve(['backing-a']))).toBe(true);
    });

    it('stops reading once its approval has ended', async () => {
      const ended = port('a', 'dp-a', ['asset-orders']);
      Object.assign(ended.dataProduct.inputConsents[0], {
        expiresAt: new Date(Date.now() - 1000),
      });
      const { resolver } = setup({
        ports: { 'backing-a': ended },
        groupCatalogTables: { 'grp-fin': [ordersTable] },
      });
      const result = await resolver.resolve(['backing-a']);
      expect('refused' in result && result.refused.message).toMatch(/ended/);
    });

    it('reads nothing through an approval given to another team', async () => {
      const moved = port('a', 'dp-a', ['asset-orders']);
      Object.assign(moved.dataProduct.inputConsents[0], {
        approvedOwningGroupId: 'grp-old',
      });
      const { resolver } = setup({
        ports: { 'backing-a': moved },
        groupCatalogTables: locked,
      });
      const result = await resolver.resolve(['backing-a']);
      expect('refused' in result && result.refused).toMatchObject({
        code: 'output_port_consent_pending',
        message: expect.stringContaining('not yet agreed'),
      });
    });

    // Reading a table is not republishing it: a new product of that team
    // would be asked too, so a move is no way around the owner.
    it('pauses after a move even when the new team may read the table on its own', async () => {
      const moved = port('a', 'dp-a', ['asset-orders']);
      Object.assign(moved.dataProduct.inputConsents[0], {
        approvedOwningGroupId: 'grp-old',
      });
      const { resolver } = setup({
        ports: { 'backing-a': moved },
        groupCatalogTables: { 'grp-fin': [ordersTable] },
      });
      const result = await resolver.resolve(['backing-a']);
      expect('refused' in result && result.refused.code).toBe(
        'output_port_consent_pending',
      );
    });

    it('reads again once the owner agreed to the new team', async () => {
      const moved = port('a', 'dp-a', ['asset-orders']);
      Object.assign(moved.dataProduct.inputConsents[0], {
        approvedOwningGroupId: 'grp-fin',
      });
      const { resolver } = setup({
        ports: { 'backing-a': moved },
        groupCatalogTables: { 'grp-fin': [ordersTable] },
      });
      expect('ports' in (await resolver.resolve(['backing-a']))).toBe(true);
    });

    it('never outweighs a block', async () => {
      const blocked = port('a', 'dp-a', ['asset-orders']);
      blocked.dataProduct.blocks = [
        { scopeType: 'asset', scopeId: 'asset-orders' },
      ];
      const { resolver } = setup({
        ports: { 'backing-a': blocked },
        groupCatalogTables: locked,
      });
      const result = await resolver.resolve(['backing-a']);
      expect('refused' in result && result.refused.code).toBe(
        'output_port_blocked',
      );
    });
  });
});

describe('columns that arrive masked already', () => {
  const column = (name: string, ...from: string[]) => ({
    name,
    type: 'VARCHAR',
    upstreams: from.map((c) => ({ assetId: 'a', column: c })),
    traced: true,
  });
  const inputs = [
    {
      source: {},
      table: {
        assetId: 'a',
        masks: [
          { column: 'email', action: 'mask', mask: 'hash' },
          { column: 'phone', action: 'mask', mask: 'partial' },
          { column: 'name', action: 'mask', mask: 'redact' },
        ],
      },
    },
  ] as never;

  it('finds hashed and last-four columns, only when every upstream has that same mask', () => {
    expect(
      premaskedColumns(
        [
          column('email', 'email'),
          column('phone', 'phone'),
          column('name', 'name'),
          column('mixed', 'email', 'phone'),
          column('phone_or_clear', 'phone', 'country'),
          { ...column('untraced', 'phone'), traced: false },
        ] as never,
        inputs,
      ),
    ).toEqual([
      { column: 'email', mask: 'hash' },
      { column: 'phone', mask: 'partial' },
    ]);
  });

  it('says which columns arrive masked, whatever their reader sees', () => {
    const arrives = arrivingMasks({
      inputs,
      described: [
        column('email', 'email'),
        column('phone', 'phone'),
        column('either', 'email', 'phone'),
        column('phone_or_clear', 'phone', 'country'),
        column('email_or_clear', 'email', 'country'),
        column('country', 'country'),
        { ...column('people', 'email'), transform: 'AGGREGATED' },
        column('made_up'),
      ],
    });
    expect(arrives.map(({ column: name, mask }) => [name, mask])).toEqual([
      ['email', 'hash'],
      ['phone', 'partial'],
      ['either', 'partial'],
      ['phone_or_clear', 'partial'],
      ['email_or_clear', 'redact'],
    ]);
  });

  it('passes a mask on through a product over a product', () => {
    const through = (masks: unknown[]) =>
      arrivingMasks({
        described: [column('mail', 'email')],
        inputs: [
          {
            table: { assetId: 'a', masks },
            nested: {
              described: [
                {
                  name: 'email',
                  traced: true,
                  upstreams: [{ assetId: 'b', column: 'email' }],
                },
              ],
              inputs: [
                {
                  table: {
                    assetId: 'b',
                    masks: [
                      { column: 'email', action: 'mask', mask: 'redact' },
                    ],
                  },
                },
              ],
            },
          },
        ],
      } as never);
    expect(through([])).toEqual([
      { column: 'mail', action: 'mask', mask: 'redact' },
    ]);
    // Hashing `***` afterwards does not bring the values back.
    expect(
      through([{ column: 'email', action: 'mask', mask: 'hash' }]),
    ).toEqual([{ column: 'mail', action: 'mask', mask: 'redact' }]);
  });

  it('drops only the same mask: a stricter one for the reader stays', () => {
    const table = {
      masks: [
        { column: 'email', action: 'mask', mask: 'hash' },
        { column: 'Phone', action: 'mask', mask: 'partial' },
        { column: 'mobile', action: 'mask', mask: 'redact' },
        { column: 'fax', action: 'hide' },
        { column: 'other', action: 'mask', mask: 'partial' },
      ],
    } as never;
    const left = withoutRepeatedMasks(table, [
      { column: 'email', mask: 'hash' },
      { column: 'phone', mask: 'partial' },
      { column: 'mobile', mask: 'partial' },
      { column: 'fax', mask: 'partial' },
    ]);
    expect(left.masks?.map((m) => m.column)).toEqual([
      'mobile',
      'fax',
      'other',
    ]);
  });
});
