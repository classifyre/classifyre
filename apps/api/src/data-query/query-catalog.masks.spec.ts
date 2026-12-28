import { CLS_CONNECTION_SCOPE } from './connection-scope';
import { CLS_PERSON } from '../identity/iam-access-policy';
import { groupPrincipal } from './data-principal';
import { mayQuery, QueryCatalogService } from './query-catalog.service';

/**
 * Column hide/mask in the catalog (docs/prd/DQ-data-query.md §5.8): who reads
 * a table in clear, and what everyone else's catalog and job get.
 */
const TABLE = {
  assetId: 'a-1',
  sourceId: 's-1',
  name: 'customers',
  schema: 'crm',
  table: 'customers',
  sqlName: 'lake.crm.customers',
  columns: [
    { name: 'id', type: 'BIGINT' },
    { name: 'email', type: 'VARCHAR' },
    { name: 'api_key', type: 'VARCHAR' },
    { name: 'country', type: 'VARCHAR' },
  ],
  queryable: true,
  location: { kind: 'file' },
};

const PUBLISHED = { outputs: new Map(), rules: [] };

function service(input: {
  capabilities?: string[];
  unmaskAssets?: string[];
  governs?: { scopeType: 'ASSET' | 'SOURCE'; scopeId: string }[];
  notes?: {
    assetId: string;
    columnName: string;
    access: string | null;
    maskKind: string | null;
    classification: string | null;
  }[];
  /** Row rules of a-1, when it filters rows. */
  rowRules?: { principalRef: string; conditions: unknown }[];
  /** Assets whose notebook declares what its columns hold (QC §5.8). */
  declared?: { id: string; metadata: unknown }[];
  /** The columns a-1's findings name; null: a finding naming none. */
  findingColumns?: (string | null)[];
  /** What an AI detector with a level says about the whole of a-1. */
  wholeTable?: { level: string; columns?: string[]; type?: string };
  /** The table, when not the file table. */
  table?: unknown;
  /** Its source's type, when not S3. */
  sourceType?: string;
  /** s-1 holds the published results of a workflow. */
  isResult?: boolean;
}) {
  const about = input.wholeTable && {
    asset_id: 'a-1',
    column: null,
    detector_type: 'CUSTOM',
    finding_type: 'hr_record',
    detector_level: input.wholeTable.level,
    detector_columns: input.wholeTable.columns ?? [],
    detector_schema: { type: input.wholeTable.type ?? 'LLM', entities: null },
  };
  const derived = [
    {
      asset_id: 'a-1',
      column: 'email',
      detector_type: 'PII',
      finding_type: 'EMAIL_ADDRESS',
    },
    {
      asset_id: 'a-1',
      column: 'api_key',
      detector_type: 'SECRETS',
      finding_type: 'AWS_KEY',
    },
  ];
  const prisma = {
    // Two reads of the findings: what they classify, and which columns the
    // findings of file tables name.
    $queryRaw: jest.fn((sql: TemplateStringsArray) =>
      Promise.resolve(
        sql.join('?').includes('ANY(') && input.findingColumns
          ? input.findingColumns.map((column) => ({ asset_id: 'a-1', column }))
          : sql.join('?').includes('ANY(')
            ? [about].filter(Boolean)
            : [...derived, about].filter(Boolean),
      ),
    ),
    assetColumnAnnotation: {
      findMany: jest.fn().mockResolvedValue(input.notes ?? []),
    },
    dataProductOutputPort: { findMany: jest.fn().mockResolvedValue([]) },
    asset: { findMany: jest.fn().mockResolvedValue(input.declared ?? []) },
    assetRowPolicy: {
      findMany: jest.fn().mockResolvedValue(
        input.rowRules
          ? [
              {
                assetId: 'a-1',
                asset: { sourceId: 's-1' },
                rules: input.rowRules,
              },
            ]
          : [],
      ),
    },
    governanceRole: {
      findMany: jest.fn(({ where }: { where: { role: unknown } }) =>
        Promise.resolve(
          typeof where.role === 'object' ? (input.governs ?? []) : [],
        ),
      ),
    },
  };
  const values: Record<string, unknown> = {
    [CLS_PERSON]: { actorRef: 'user:zephyr', groupIds: ['g-1'] },
    [CLS_CONNECTION_SCOPE]: undefined,
  };
  const cls = {
    isActive: () => true,
    get: (key: string) => values[key],
  };
  const actors = { current: () => ({ ref: 'user:zephyr', id: 'user:zephyr' }) };
  const caps = new Set(input.capabilities ?? ['data.query', 'asset.view']);
  const policy = {
    check: jest.fn((_actor: unknown, capability: string) =>
      Promise.resolve({ allow: caps.has(capability) }),
    ),
    capabilities: jest.fn().mockResolvedValue(caps),
    resourceGrants: (capability: string) =>
      capability === 'data.unmask'
        ? { sourceIds: [], assetIds: input.unmaskAssets ?? [] }
        : { sourceIds: [], assetIds: [] },
  };
  const svc = new QueryCatalogService(
    prisma as never,
    cls as never,
    actors as never,
    policy,
  );
  jest.spyOn(svc, 'settings').mockResolvedValue({
    maxRows: 10,
    timeoutSeconds: 10,
    exportMaxRows: 10,
    workflowMaxRows: null,
    updatedBy: null,
    updatedAt: null,
  });
  jest.spyOn(svc, 'tables').mockResolvedValue({
    at: Date.now(),
    published: new Map(input.isResult ? [['s-1', PUBLISHED]] : []) as never,
    sources: [
      {
        id: 's-1',
        name: 'Lake',
        type: input.sourceType ?? 'S3',
        sqlName: 'lake',
        queryable: true,
      },
    ],
    tables: [(input.table ?? TABLE) as never],
  });
  return { svc, prisma };
}

async function table(svc: QueryCatalogService) {
  const catalog = await svc.catalog();
  return catalog.sources[0].tables[0];
}

describe('QueryCatalogService column masks', () => {
  it('keeps the masks of a published result while the next one is checked, but does not hand them on', async () => {
    const file = {
      name: 'deliveries',
      key: 'runs/1/deliveries',
      classes: { country: 'personal' },
    };
    const { svc } = service({
      table: { ...TABLE, location: { kind: 'result', key: file.key } },
    });
    const listed = await svc.tables();
    jest.spyOn(svc, 'tables').mockResolvedValue({
      ...listed,
      published: new Map([
        [
          's-1',
          {
            ...PUBLISHED,
            outputs: new Map([[file.name, file]]),
            scannedAgain: true,
          },
        ],
      ]) as never,
    });
    const country = async (asScanned?: boolean) =>
      (await svc.classificationsOf(['a-1'], asScanned))
        .get('a-1')
        ?.get('country');
    expect(await country()).toBe('personal');
    // Nothing was found in the new rows, so the new result is not personal.
    expect(await country(true)).toBeUndefined();
    expect(await country()).toBe('personal');
  });

  it('masks personal data and hides secrets by default', async () => {
    const { svc } = service({});
    const t = await table(svc);
    expect(t.columns.map((c) => [c.name, c.access ?? 'clear'])).toEqual([
      ['id', 'clear'],
      ['email', 'mask'],
      ['country', 'clear'],
    ]);
    expect(t.hiddenColumns).toBe(1);
    expect(t.masks).toEqual([
      { column: 'email', action: 'mask', mask: 'redact' },
      { column: 'api_key', action: 'hide' },
    ]);
  });

  it('masks what a notebook declares its table columns hold, never less than findings', async () => {
    const { svc, prisma } = service({
      declared: [
        {
          id: 'a-1',
          metadata: {
            query: 'scan',
            columns: [
              { name: 'country', type: 'VARCHAR', classification: 'personal' },
              // Weaker than what the findings say: the findings win.
              { name: 'email', type: 'VARCHAR', classification: 'public' },
              { name: 'id', type: 'BIGINT', classification: 'not-a-class' },
            ],
          },
        },
      ],
    });
    const t = await table(svc);
    expect(t.masks).toEqual([
      { column: 'email', action: 'mask', mask: 'redact' },
      { column: 'api_key', action: 'hide' },
      { column: 'country', action: 'mask', mask: 'redact' },
    ]);
    // Only a custom source's tables: indexed columns first, so a workspace of
    // millions of file assets never has its metadata read for this.
    expect(prisma.asset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sourceType: 'CUSTOM',
          assetType: 'table',
        }),
      }),
    );
  });

  it("follows a steward's choice over the classification", async () => {
    const { svc } = service({
      notes: [
        {
          assetId: 'a-1',
          columnName: 'email',
          access: 'clear',
          maskKind: null,
          classification: null,
        },
        {
          assetId: 'a-1',
          columnName: 'country',
          access: 'mask',
          maskKind: 'hash',
          classification: null,
        },
      ],
    });
    const t = await table(svc);
    expect(t.masks).toEqual([
      { column: 'country', action: 'mask', mask: 'hash' },
      { column: 'api_key', action: 'hide' },
    ]);
  });

  it('reads in clear with data.unmask on the workspace', async () => {
    const { svc } = service({
      capabilities: ['data.query', 'data.unmask'],
    });
    const t = await table(svc);
    expect(t.masks).toBeUndefined();
    expect(t.hiddenColumns).toBeUndefined();
    expect(t.columns.find((c) => c.name === 'api_key')).toMatchObject({
      access: 'hide',
      inClear: true,
    });
  });

  it('reads in clear with an unmasked Data reader grant on the table', async () => {
    const { svc } = service({ unmaskAssets: ['a-1'] });
    expect((await table(svc)).masks).toBeUndefined();
  });

  it('reads in clear what the person (or their group) stewards', async () => {
    const { svc, prisma } = service({
      governs: [{ scopeType: 'SOURCE', scopeId: 's-1' }],
    });
    expect((await table(svc)).masks).toBeUndefined();
    const call = prisma.governanceRole.findMany.mock.calls.find(
      ([arg]) => typeof arg.where.role === 'object',
    );
    expect(call?.[0].where).toMatchObject({
      role: { in: ['OWNER', 'STEWARD'] },
      principalRef: { in: ['user:zephyr', 'group:g-1'] },
    });
  });
});

describe('QueryCatalogService workflow results (WF rule 6)', () => {
  const steward = [{ scopeType: 'SOURCE' as const, scopeId: 's-1' }];
  const opens = async (input: Parameters<typeof service>[0]) => {
    const { svc } = service(input);
    const scope = await svc.scope();
    return {
      table: (await table(svc))?.canQuery ?? false,
      // The same answer where a request or a quality rule asks for it.
      asked: mayQuery(scope, { sourceId: 's-1', assetId: 'a-1' }),
    };
  };

  it('stay closed to somebody who only reads the whole workspace', async () => {
    expect(await opens({ isResult: true })).toEqual({
      table: false,
      asked: false,
    });
  });

  it('open to their owner and stewards, with or without data.query', async () => {
    const open = { table: true, asked: true };
    expect(await opens({ isResult: true, governs: steward })).toEqual(open);
    expect(
      await opens({
        isResult: true,
        governs: steward,
        capabilities: ['asset.view'],
      }),
    ).toEqual(open);
  });

  it('are no rule for other tables: a steward of one needs a grant', async () => {
    expect(
      await opens({ governs: steward, capabilities: ['asset.view'] }),
    ).toEqual({ table: false, asked: false });
  });
});

describe('QueryCatalogService row filters (DQ §5.10)', () => {
  const region = (values: string[]) => [
    { column: 'country', op: 'in', values },
  ];

  it('reads every row of a table that does not filter rows', async () => {
    const { svc } = service({});
    expect((await table(svc)).rowFilter).toBeUndefined();
  });

  it('reads the rows of the rules for everyone and for their groups only', async () => {
    const { svc } = service({
      rowRules: [
        { principalRef: 'group:g-1', conditions: region(['AT']) },
        { principalRef: 'everyone', conditions: region(['DE']) },
        { principalRef: 'group:g-2', conditions: region(['FR']) },
      ],
    });
    expect((await table(svc)).rowFilter).toEqual({
      anyOf: [region(['AT']), region(['DE'])],
    });
  });

  it('reads no row without a rule for them', async () => {
    const { svc } = service({
      rowRules: [{ principalRef: 'group:g-2', conditions: region(['FR']) }],
    });
    expect((await table(svc)).rowFilter).toEqual({ anyOf: [] });
  });

  it('reads every row through a rule without conditions', async () => {
    const { svc } = service({
      rowRules: [{ principalRef: 'group:g-1', conditions: [] }],
    });
    expect((await table(svc)).rowFilter).toBeUndefined();
  });

  it('is not filtered on what they own or steward, even with data.unmask aside', async () => {
    const { svc } = service({
      governs: [{ scopeType: 'ASSET', scopeId: 'a-1' }],
      rowRules: [{ principalRef: 'group:g-2', conditions: region(['FR']) }],
    });
    expect((await table(svc)).rowFilter).toBeUndefined();
  });

  it('filters people who read in clear: unmasking is about columns', async () => {
    const { svc } = service({
      capabilities: ['data.query', 'data.unmask'],
      rowRules: [{ principalRef: 'group:g-1', conditions: region(['AT']) }],
    });
    const t = await table(svc);
    expect(t.masks).toBeUndefined();
    expect(t.rowFilter).toEqual({ anyOf: [region(['AT'])] });
  });

  it('lets a stored rule that no longer parses select nothing', async () => {
    const { svc } = service({
      rowRules: [{ principalRef: 'group:g-1', conditions: 'everything' }],
    });
    expect((await table(svc)).rowFilter).toEqual({ anyOf: [] });
  });
});

describe('QueryCatalogService Data Product Output Port floors (RFC-DP-001)', () => {
  function withDataset(notes: Parameters<typeof service>[0]['notes'] = []) {
    const { svc, prisma } = service({ notes });
    prisma.dataProductOutputPort.findMany.mockResolvedValue([
      {
        backingAssetId: 'ds-1',
        inputs: ['a-1'],
        columns: [
          {
            name: 'contact',
            type: 'VARCHAR',
            upstreams: [{ assetId: 'a-1', column: 'email' }],
            traced: true,
          },
          {
            name: 'country',
            type: 'VARCHAR',
            upstreams: [{ assetId: 'a-1', column: 'country' }],
            traced: true,
          },
          { name: 'mystery', type: 'VARCHAR', upstreams: [], traced: false },
        ],
      },
    ]);
    return svc;
  }

  it('carries the input columns’ classification to the output', async () => {
    const masks = await withDataset().columnMasks();
    expect(masks.get('ds-1')).toEqual([
      // email is personal → masked; country unclassified → clear; untraced
      // takes the strictest input column (api_key: secret) → hidden.
      { column: 'contact', action: 'mask', mask: 'redact' },
      { column: 'mystery', action: 'hide' },
    ]);
  });

  it('passes on the mask kind an input steward chose (a hash stays a hash)', async () => {
    const masks = await withDataset([
      {
        assetId: 'a-1',
        columnName: 'email',
        access: 'mask',
        maskKind: 'hash',
        classification: null,
      },
    ]).columnMasks();
    // Partners joining on the hashed e-mail get the same hash the input's
    // readers do, not a redacted value.
    expect(masks.get('ds-1')).toContainEqual({
      column: 'contact',
      action: 'mask',
      mask: 'hash',
    });
  });

  it('a mask kind alone on an input applies to its classification', async () => {
    const masks = await withDataset([
      {
        assetId: 'a-1',
        columnName: 'email',
        access: null,
        maskKind: 'partial',
        classification: null,
      },
    ]).columnMasks();
    expect(masks.get('ds-1')).toContainEqual({
      column: 'contact',
      action: 'mask',
      mask: 'partial',
    });
  });

  it('a dataset steward cannot show a hashed input in clear', async () => {
    const masks = await withDataset([
      {
        assetId: 'a-1',
        columnName: 'email',
        access: 'mask',
        maskKind: 'hash',
        classification: null,
      },
      {
        assetId: 'ds-1',
        columnName: 'contact',
        access: 'clear',
        maskKind: null,
        classification: 'public',
      },
    ]).columnMasks();
    expect(masks.get('ds-1')).toContainEqual({
      column: 'contact',
      action: 'mask',
      mask: 'hash',
    });
  });

  it('a steward of the dataset cannot loosen what it inherits', async () => {
    const masks = await withDataset([
      {
        assetId: 'ds-1',
        columnName: 'contact',
        access: 'clear',
        maskKind: null,
        classification: 'public',
      },
      {
        assetId: 'ds-1',
        columnName: 'country',
        access: 'hide',
        maskKind: null,
        classification: null,
      },
    ]).columnMasks();
    expect(masks.get('ds-1')).toEqual([
      { column: 'contact', action: 'mask', mask: 'redact' },
      { column: 'country', action: 'hide' },
      { column: 'mystery', action: 'hide' },
    ]);
  });
});

describe('QueryCatalogService visual schema metadata & governance-filtered relations', () => {
  const ORDERS = {
    assetId: 'a-2',
    sourceId: 's-1',
    name: 'orders',
    schema: 'crm',
    table: 'orders',
    sqlName: 'lake.crm.orders',
    rowCount: 1500,
    columns: [
      { name: 'id', type: 'BIGINT', isPrimaryKey: true, nullable: false },
      { name: 'customer_id', type: 'BIGINT', nullable: false },
      { name: 'secret_ref', type: 'VARCHAR', nullable: true },
      { name: 'restricted_ref', type: 'VARCHAR', nullable: true },
    ],
    queryable: true,
    location: { kind: 'file' },
  };

  const CUSTOMERS_RICH = {
    ...TABLE,
    rowCount: 420,
    columns: [
      { name: 'id', type: 'BIGINT', isPrimaryKey: true, nullable: false },
      { name: 'email', type: 'VARCHAR', nullable: false },
      { name: 'api_key', type: 'VARCHAR', nullable: true },
      { name: 'country', type: 'VARCHAR', nullable: true },
    ],
  };

  function multiTableService(input: {
    capabilities?: string[];
    governs?: { scopeType: 'ASSET' | 'SOURCE'; scopeId: string }[];
    grantAssets?: string[];
    connection?: { sourceIds: string[]; assetIds: string[] };
    rowRules?: { principalRef: string; conditions: unknown }[];
    relations?: {
      fromAssetId: string;
      fromColumn?: string;
      toAssetId: string;
      toColumn?: string;
      constraintName?: string;
      cardinality?: '1-1' | '1-N' | 'N-1' | 'N-N';
    }[];
  }) {
    const { svc, prisma } = service({
      capabilities: input.capabilities,
      governs: input.governs,
      rowRules: input.rowRules,
      notes: [
        {
          assetId: 'a-2',
          columnName: 'secret_ref',
          access: 'hide',
          maskKind: null,
          classification: null,
        },
        {
          assetId: 'a-2',
          columnName: 'restricted_ref',
          access: 'restrict',
          maskKind: null,
          classification: null,
        },
      ],
    });
    // Override policy resourceGrants & CLS connection if provided
    const anySvc = svc as unknown as {
      policy: {
        resourceGrants: (cap: string) => {
          sourceIds: string[];
          assetIds: string[];
        };
      };
      cls: { isActive: () => boolean; get: (k: string) => unknown };
    };
    if (input.grantAssets) {
      anySvc.policy.resourceGrants = (cap: string) =>
        cap === 'data.query'
          ? { sourceIds: [], assetIds: input.grantAssets ?? [] }
          : { sourceIds: [], assetIds: [] };
    }
    if (input.connection) {
      const origGet = anySvc.cls.get.bind(anySvc.cls);
      anySvc.cls.get = (key: string) =>
        key === CLS_CONNECTION_SCOPE
          ? {
              mode: 'allow',
              sourceIds: new Set(input.connection!.sourceIds),
              assetIds: new Set(input.connection!.assetIds),
            }
          : origGet(key);
    }
    jest.spyOn(svc, 'tables').mockResolvedValue({
      at: Date.now(),
      published: new Map(),
      sources: [
        {
          id: 's-1',
          name: 'Lake',
          type: 'S3',
          sqlName: 'lake',
          queryable: true,
        },
      ],
      tables: [CUSTOMERS_RICH as never, ORDERS as never],
      relations: input.relations ?? [
        {
          fromAssetId: 'a-2',
          fromColumn: 'customer_id',
          toAssetId: 'a-1',
          toColumn: 'id',
          constraintName: 'fk_orders_customer',
          cardinality: 'N-1',
        },
        {
          fromAssetId: 'a-2',
          fromColumn: 'secret_ref',
          toAssetId: 'a-1',
          toColumn: 'api_key',
          constraintName: 'fk_orders_secret_api_key',
          cardinality: 'N-1',
        },
        {
          fromAssetId: 'a-2',
          fromColumn: 'restricted_ref',
          toAssetId: 'a-1',
          toColumn: 'id',
          constraintName: 'fk_orders_restricted',
          cardinality: 'N-1',
        },
      ],
    });
    return { svc, prisma };
  }

  it('returns rowCount, isPrimaryKey, nullable and drops hidden/restricted FK relations for regular callers', async () => {
    const { svc } = multiTableService({});
    const cat = await svc.publicCatalog();
    const customers = cat.sources[0].tables.find((t) => t.assetId === 'a-1')!;
    const orders = cat.sources[0].tables.find((t) => t.assetId === 'a-2')!;

    expect(customers.rowCount).toBe(420);
    expect(orders.rowCount).toBe(1500);
    expect(customers.columns.find((c) => c.name === 'id')).toMatchObject({
      isPrimaryKey: true,
      nullable: false,
    });
    // Only the visible customer_id -> id FK survives; hidden & restricted FKs (and their constraintNames) are dropped.
    expect(cat.relations).toEqual([
      {
        fromAssetId: 'a-2',
        fromColumn: 'customer_id',
        toAssetId: 'a-1',
        toColumn: 'id',
        constraintName: 'fk_orders_customer',
        cardinality: 'N-1',
      },
    ]);
    expect(JSON.stringify(cat)).not.toContain('secret_ref');
    expect(JSON.stringify(cat)).not.toContain('restricted_ref');
    expect(JSON.stringify(cat)).not.toContain('api_key');
  });

  it('reveals hidden FK to data.unmask holders while STILL hiding restricted FK', async () => {
    const { svc } = multiTableService({
      capabilities: ['data.query', 'data.unmask', 'asset.view'],
    });
    const cat = await svc.publicCatalog();
    expect(cat.relations).toEqual([
      expect.objectContaining({
        fromColumn: 'customer_id',
        toColumn: 'id',
      }),
      expect.objectContaining({
        fromColumn: 'secret_ref',
        toColumn: 'api_key',
      }),
    ]);
    expect(JSON.stringify(cat)).not.toContain('restricted_ref');
  });

  it('reveals restricted FK only to owners/stewards', async () => {
    const { svc } = multiTableService({
      governs: [{ scopeType: 'SOURCE', scopeId: 's-1' }],
    });
    const cat = await svc.publicCatalog();
    expect(cat.relations).toHaveLength(3);
  });

  it("hides restricted columns from a Data Product's owning group, even on a table it owns", async () => {
    const { svc } = multiTableService({
      governs: [{ scopeType: 'SOURCE', scopeId: 's-1' }],
    });
    const owningGroup = groupPrincipal({
      groupId: 'g-1',
      lineage: ['g-1'],
      capabilities: new Set(['data.query', 'data.unmask'] as const),
      resourceGrants: {
        'data.query': { sourceIds: ['s-1'], assetIds: [] },
        'data.unmask': { sourceIds: ['s-1'], assetIds: [] },
      },
    });
    const cat = await svc.catalog(owningGroup);
    const orders = cat.sources[0].tables.find((t) => t.assetId === 'a-2')!;
    expect(orders.columns.map((c) => c.name)).not.toContain('restricted_ref');
    expect(orders.columns.map((c) => c.name)).toContain('secret_ref');
    expect(orders.masks).toEqual([
      { column: 'restricted_ref', action: 'hide' },
    ]);
  });

  it('drops relations touching tables invisible to a data-consumer (seeLocked: false)', async () => {
    const { svc } = multiTableService({
      capabilities: [],
      grantAssets: ['a-2'],
    });
    const cat = await svc.publicCatalog();
    expect(cat.sources[0].tables.map((t) => t.assetId)).toEqual(['a-2']);
    expect(cat.relations).toEqual([]);
  });

  it('omits rowCount on row-filtered tables so unfiltered cardinality is never leaked', async () => {
    const { svc } = multiTableService({
      rowRules: [
        {
          principalRef: 'group:g-1',
          conditions: [{ column: 'country', op: 'in', values: ['AT'] }],
        },
      ],
    });
    const cat = await svc.publicCatalog();
    const customers = cat.sources[0].tables.find((t) => t.assetId === 'a-1')!;
    const orders = cat.sources[0].tables.find((t) => t.assetId === 'a-2')!;
    expect(customers.rowFilter).toBeDefined();
    expect(customers.rowCount).toBeUndefined();
    expect(orders.rowCount).toBe(1500);
  });

  it('unpacks multi-FK Edge.evidence.foreign_keys and strips FKs touching hidden/restricted columns', async () => {
    const { svc, prisma } = multiTableService({});
    // Wire prisma.edge.findMany to return the exact shape CLI writes to Edge.evidence
    (prisma as Record<string, unknown>).edge = {
      findMany: jest.fn().mockResolvedValue([
        {
          fromId: 'a-2',
          toId: 'a-1',
          metadata: null,
          fieldMappings: null,
          evidence: {
            foreign_keys: [
              {
                fromColumn: 'customer_id',
                toColumn: 'id',
                constraintName: 'fk_orders_customer',
              },
              {
                fromColumn: 'secret_ref',
                toColumn: 'api_key',
                constraintName: 'fk_orders_secret_api_key',
              },
              {
                fromColumn: 'restricted_ref',
                toColumn: 'id',
                constraintName: 'fk_orders_restricted',
              },
            ],
          },
        },
      ]),
    };

    const raw = await (
      svc as unknown as {
        loadForeignKeyRelations: (ids: string[]) => Promise<unknown[]>;
      }
    ).loadForeignKeyRelations(['a-1', 'a-2']);
    expect(raw).toEqual([
      {
        fromAssetId: 'a-2',
        fromColumn: 'customer_id',
        toAssetId: 'a-1',
        toColumn: 'id',
        constraintName: 'fk_orders_customer',
        cardinality: 'N-1',
      },
      {
        fromAssetId: 'a-2',
        fromColumn: 'secret_ref',
        toAssetId: 'a-1',
        toColumn: 'api_key',
        constraintName: 'fk_orders_secret_api_key',
        cardinality: 'N-1',
      },
      {
        fromAssetId: 'a-2',
        fromColumn: 'restricted_ref',
        toAssetId: 'a-1',
        toColumn: 'id',
        constraintName: 'fk_orders_restricted',
        cardinality: 'N-1',
      },
    ]);

    // Feed unpacked relations through publicCatalog() governance filter
    jest.spyOn(svc, 'tables').mockResolvedValue({
      at: Date.now(),
      published: new Map(),
      sources: [
        {
          id: 's-1',
          name: 'Lake',
          type: 'S3',
          sqlName: 'lake',
          queryable: true,
        },
      ],
      tables: [CUSTOMERS_RICH as never, ORDERS as never],
      relations: raw as never,
    });
    const cat = await svc.publicCatalog();
    expect(cat.relations).toEqual([
      {
        fromAssetId: 'a-2',
        fromColumn: 'customer_id',
        toAssetId: 'a-1',
        toColumn: 'id',
        constraintName: 'fk_orders_customer',
        cardinality: 'N-1',
      },
    ]);
    expect(JSON.stringify(cat)).not.toContain('fk_orders_secret_api_key');
    expect(JSON.stringify(cat)).not.toContain('fk_orders_restricted');
  });
});

/**
 * A mask is keyed on a column's name, so a finding that names none, or one the
 * table does not have, can be covered by no mask (a JSON file once scanned as
 * one text; a title line read as the header). Such a file is not queried by
 * anyone who would read it masked.
 */
describe('QueryCatalogService file tables no mask can cover', () => {
  it.each([
    ['a finding names no column', [null]],
    ['a finding names a column the table does not have', ['email', 'Report']],
  ])('is closed to a masked reader when %s', async (_why, findingColumns) => {
    const { svc } = service({ findingColumns });
    const t = await table(svc);
    expect(t.canQuery).toBe(false);
    expect(t.reason).toContain('cannot be matched to a column');
  });

  it('stays open to someone who reads it in clear', async () => {
    const { svc } = service({
      findingColumns: [null],
      unmaskAssets: ['a-1'],
    });
    const t = await table(svc);
    expect(t.canQuery).toBe(true);
    expect(t.reason).toBeUndefined();
  });

  it('matches column names whatever their case', async () => {
    const { svc } = service({ findingColumns: ['Email', 'API_KEY'] });
    expect((await table(svc)).canQuery).toBe(true);
  });

  it("leaves database tables to their own columns' names", async () => {
    const { svc } = service({
      findingColumns: [null],
      table: { ...TABLE, location: { kind: 'catalog' } },
    });
    expect((await table(svc)).canQuery).toBe(true);
  });
});

/**
 * A document store's scan says which field a finding is in. Scans before QC6
 * did not, and SQL showed the field in clear to someone who reads it masked.
 */
describe('QueryCatalogService tables of documents and nodes', () => {
  const documents = (sourceType: string, findingColumns: (string | null)[]) =>
    service({
      findingColumns,
      sourceType,
      table: { ...TABLE, location: { kind: 'connector' } },
    });

  it.each(['MEILISEARCH', 'NEO4J'])(
    'closes a %s table with personal data in no known field',
    async (sourceType) => {
      const t = await table(documents(sourceType, ['email', null]).svc);
      expect(t.canQuery).toBe(false);
      expect(t.reason).toContain('cannot be matched to a column');
    },
  );

  it('masks instead when every finding names its field', async () => {
    const t = await table(documents('MEILISEARCH', ['email']).svc);
    expect(t.canQuery).toBe(true);
    expect(t.masks).toContainEqual(
      expect.objectContaining({ column: 'email', action: 'mask' }),
    );
  });

  it('stays open for a field no scan recorded: SQL never shows it', async () => {
    const t = await table(documents('MEILISEARCH', ['phone']).svc);
    expect(t.canQuery).toBe(true);
  });

  it('leaves databases read live to their own columns', async () => {
    const t = await table(documents('SNOWFLAKE', [null]).svc);
    expect(t.canQuery).toBe(true);
  });
});

describe('QueryCatalogService findings about a whole table (GOV §5.1)', () => {
  const masked = (t: Awaited<ReturnType<typeof table>>) =>
    (t.masks ?? []).map((m) => `${m.column}:${m.action}`).sort();

  it('protects every column, a stricter level on one still winning', async () => {
    const { svc } = service({ wholeTable: { level: 'personal' } });
    const t = await table(svc);
    expect(masked(t)).toEqual([
      'api_key:hide',
      'country:mask',
      'email:mask',
      'id:mask',
    ]);
    expect(t.canQuery).toBe(true);
  });

  it('protects only the columns the detector lists', async () => {
    const { svc } = service({
      wholeTable: { level: 'sensitive', columns: ['COUNTRY'] },
    });
    expect(masked(await table(svc))).toEqual([
      'api_key:hide',
      'country:mask',
      'email:mask',
    ]);
  });

  it('protects every column where the table has none of those', async () => {
    const { svc } = service({
      wholeTable: { level: 'sensitive', columns: ['salary'] },
    });
    expect(masked(await table(svc))).toHaveLength(4);
  });

  it("leaves a steward's own setting on a column alone", async () => {
    const { svc } = service({
      wholeTable: { level: 'sensitive' },
      notes: [
        {
          assetId: 'a-1',
          columnName: 'id',
          access: 'clear',
          maskKind: null,
          classification: null,
        },
      ],
    });
    expect(masked(await table(svc))).not.toContain('id:mask');
  });

  it('only labels with confidential', async () => {
    const { svc } = service({ wholeTable: { level: 'confidential' } });
    expect(masked(await table(svc))).toEqual(['api_key:hide', 'email:mask']);
  });

  it.each(['file', 'catalog'])(
    'closes a %s table whose columns no scan recorded: no mask can cover it',
    async (kind) => {
      const bare = { ...TABLE, columns: [], location: { kind } };
      const closed = service({
        wholeTable: { level: 'sensitive' },
        table: bare,
      });
      const t = await table(closed.svc);
      expect(t.canQuery).toBe(false);
      expect(t.reason).toContain('cannot be matched to a column');
      const clear = service({
        wholeTable: { level: 'sensitive' },
        table: bare,
        capabilities: ['data.query', 'data.unmask'],
      });
      expect((await table(clear.svc)).canQuery).toBe(true);
    },
  );

  it('covers columns a new scan adds as soon as the table list has them', async () => {
    const { svc } = service({ wholeTable: { level: 'sensitive' } });
    await table(svc);
    const before = await svc.tables();
    jest.spyOn(svc, 'tables').mockResolvedValue({
      ...before,
      at: before.at + 1,
      tables: [
        {
          ...TABLE,
          columns: [...TABLE.columns, { name: 'salary', type: 'INT' }],
        } as never,
      ],
    });
    expect(masked(await table(svc))).toContain('salary:mask');
  });

  it('recomputes unmatchedSensitive as soon as the table list refreshes', async () => {
    const { svc } = service({ wholeTable: { level: 'sensitive' } });
    // Initially the table has columns, so masks cover it and it is open.
    expect((await table(svc)).canQuery).toBe(true);
    const first = await svc.tables();
    // A refreshed table list with no recorded columns must close it immediately.
    jest.spyOn(svc, 'tables').mockResolvedValue({
      ...first,
      at: first.at + 1,
      tables: [{ ...TABLE, columns: [] } as never],
    });
    expect((await table(svc)).canQuery).toBe(false);
    // And once a later scan records columns again, it opens with masks.
    jest.spyOn(svc, 'tables').mockResolvedValue({
      ...first,
      at: first.at + 2,
      tables: [TABLE as never],
    });
    const reopened = await table(svc);
    expect(reopened.canQuery).toBe(true);
    expect(masked(reopened)).toHaveLength(4);
  });
});

describe('tables of Data Products', () => {
  it('lists the ones of a retired product as not queryable, and says why', async () => {
    const asset = (id: string, slug: string) => ({
      id,
      name: `${slug}.main`,
      sourceId: 's-dp',
      assetType: 'table',
      metadata: {
        product_slug: slug,
        port_name: 'main',
        output_port_id: `port-${id}`,
        backing_asset_id: id,
      },
    });
    const prisma = {
      source: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's-dp',
            name: 'Data products',
            type: 'DATA_PRODUCT',
            sqlName: 'products',
          },
        ]),
      },
      asset: {
        findMany: jest
          .fn()
          .mockResolvedValue([asset('live', 'sales'), asset('gone', 'old')]),
      },
      dataProductOutputPort: {
        findMany: jest.fn().mockResolvedValue([{ backingAssetId: 'gone' }]),
      },
    };
    const svc = new QueryCatalogService(
      prisma as never,
      { isActive: () => false, get: () => undefined } as never,
      {} as never,
      {} as never,
    );
    const { tables } = await svc.tables();
    const of = (id: string) => tables.find((t) => t.assetId === id);
    expect(of('live')?.queryable).toBe(true);
    expect(of('gone')).toMatchObject({
      queryable: false,
      location: null,
      reason: 'This Data Product is retired.',
    });
  });
});
