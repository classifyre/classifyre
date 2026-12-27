import { openPort, ProductSemanticsService } from './product-semantics.service';
import { firstMetrics, keyCounts, linkCounts } from './product-semantics-sql';
import { parseSemantics, type ProductSemantics } from './product-semantics';

const columns = (...names: string[]) =>
  names.map((name) => ({
    name,
    type: name === 'amount' ? 'DECIMAL(12,2)' : 'VARCHAR',
    upstreams: [],
    traced: true,
  }));

const PUBLISHED = parseSemantics({
  tables: {
    orders: { key: ['id'], keyChecked: { at: '', hashSafe: true } },
    shops: { key: ['shop'], keyChecked: { at: '', hashSafe: true } },
  },
  links: [
    {
      id: 'l',
      from: 'orders',
      to: 'shops',
      fromColumns: ['shop'],
      toColumns: ['shop'],
      cardinality: 'many_to_one',
      hashSafe: true,
    },
  ],
  metrics: [
    {
      id: 'm',
      name: 'revenue',
      label: 'Revenue',
      description: 'Net.',
      table: 'orders',
      calculation: { kind: 'simple', aggregation: 'sum', column: 'amount' },
      sql: 'SUM(amount)',
      uses: [
        { port: 'orders', column: 'amount', as: 'amount' },
        { port: 'orders', column: 'id', as: 'key' },
      ],
    },
  ],
});

type Row = Record<string, any>;

const AMOUNT_MASKED = [{ column: 'amount', action: 'mask', mask: 'redact' }];

function setup(
  options: {
    draft?: ProductSemantics;
    masks?: Row[];
    rowFilter?: boolean;
    counts?: Row;
    metrics?: Row;
    oldPorts?: Row[];
    versions?: Row[];
    published?: ProductSemantics;
    objects?: Row[];
    columnTerms?: Row[];
    /** How the group "masked" reads: without it, no amount in clear. */
    groupMasks?: Row[];
  } = {},
) {
  const port = (id: string, names: string[], more: Row = {}) => ({
    id,
    portName: id,
    displayName: id,
    backingAssetId: `asset-${id}`,
    versionId: null,
    revision: 1,
    inputs: [],
    columns: columns(...names),
    ...more,
  });
  const row: Row = {
    id: 'dp-1',
    slug: 'sales',
    currentVersion: '2.0.0',
    lifecycleStatus: 'active',
    semantics: options.published ?? PUBLISHED,
    semanticsDraft: options.draft
      ? { semantics: options.draft, check: null }
      : null,
    semanticsDraftVersion: 3,
    outputPorts: [
      port('orders', ['id', 'shop', 'amount']),
      port('shops', ['shop', 'region']),
      ...(options.oldPorts ?? []),
    ],
  };
  const asked: Row[] = [];
  const released: Row[] = [];
  const queries: string[] = [];
  const service = new ProductSemanticsService(
    {
      dataProduct: {
        findMany: () => Promise.resolve([row]),
        updateMany: ({ where, data }: { where: Row; data: Row }) => {
          if (where.semanticsDraftVersion !== row.semanticsDraftVersion) {
            return Promise.resolve({ count: 0 });
          }
          const wanted = where.semanticsDraft?.equals;
          if (wanted && row.semanticsDraft?.check?.id !== wanted) {
            return Promise.resolve({ count: 0 });
          }
          const draft =
            data.semanticsDraft && 'semantics' in data.semanticsDraft
              ? (JSON.parse(JSON.stringify(data.semanticsDraft)) as Row)
              : null;
          Object.assign(row, data, { semanticsDraft: draft });
          return Promise.resolve({ count: 1 });
        },
      },
      assetColumnAnnotation: {
        findMany: () => Promise.resolve(options.columnTerms ?? []),
      },
      dataProductGrant: {
        findMany: () =>
          Promise.resolve(
            ['clear', 'masked', 'gone'].map((groupId) => ({ groupId })),
          ),
      },
      dataProductVersion: {
        findMany: () =>
          Promise.resolve([
            {
              version: '2.0.0',
              status: 'served',
              semanticsSnapshot: PUBLISHED,
            },
            ...(options.versions ?? []),
          ]),
        findFirst: ({ where }: { where: { version: string } }) =>
          Promise.resolve(
            where.version === '1.0.0'
              ? {
                  id: 'v1',
                  status: 'served',
                  semanticsSnapshot: PUBLISHED,
                  portsSnapshot: {
                    outputPorts: [
                      {
                        id: 'orders',
                        portName: 'orders',
                        columns: columns('id', 'amount'),
                      },
                    ],
                  },
                }
              : null,
          ),
      },
    } as never,
    {
      findProductOrThrow: () => Promise.resolve(row),
      editableProduct: () =>
        Promise.resolve({ row, person: { actorRef: 'user:olga' } }),
      optionalPerson: () => undefined,
      mayEditProduct: () => Promise.resolve(false),
      recordAudit: () => undefined,
      names: (refs: string[]) =>
        Promise.resolve(new Map(refs.map((ref) => [ref, `The ${ref}`]))),
      releaseSemantics: (_: unknown, __: unknown, input: Row) => {
        released.push(input);
        row.currentVersion = '3.0.0';
        row.semantics = input.semantics;
        return Promise.resolve('3.0.0');
      },
    } as never,
    {
      tables: () => Promise.resolve({ tables: [], relations: [] }),
      catalog: (principal?: { group: string }) =>
        Promise.resolve({
          sources: [
            {
              tables: (row.outputPorts as Row[]).map((entry) => ({
                assetId: entry.backingAssetId,
                canQuery: true,
                ...(principal?.group === 'masked'
                  ? { masks: options.groupMasks ?? AMOUNT_MASKED }
                  : entry.id === 'orders' && options.masks
                    ? { masks: options.masks }
                    : {}),
                ...(options.rowFilter ? { rowFilter: {} } : {}),
              })),
            },
          ],
        }),
    } as never,
    {
      runMetrics: (input: Row, refused?: Row) => {
        asked.push({ ...input, refused });
        return Promise.resolve({ view: { id: 'run-1' } });
      },
      runAndRead: (sql: string) => {
        queries.push(sql);
        const answer = {
          rows: 10,
          empty: 0,
          different: 10,
          hashed: 10,
          matched: 10,
          ...options.counts,
        };
        return Promise.resolve({ run: { status: 'SUCCESS' }, rows: [answer] });
      },
      checkMetrics: (input: Row) => {
        asked.push(input);
        return Promise.resolve(
          options.metrics ?? {
            run: {
              status: 'SUCCESS',
              metricQuery: {
                columns: [{ name: 'revenue', of: 'orders.revenue' }],
              },
            },
            row: { revenue: '12.50' },
            explained: [
              {
                metric: 'orders.revenue',
                sql: 'SUM(amount)',
                uses: [
                  { table: 'orders', column: 'amount', as: 'amount' },
                  { table: 'orders', column: 'id', as: 'key' },
                ],
              },
            ],
          },
        );
      },
    } as never,
    {
      principalForGroup: (group: string) =>
        Promise.resolve(group === 'gone' ? null : { group }),
      resolve: () =>
        Promise.resolve({ ports: [{ inputs: [], described: [] }] }),
    } as never,
    {
      objects: () =>
        Promise.resolve(
          new Map((options.objects ?? []).map((o) => [o.term.key, o])),
        ),
    } as never,
  );
  const checked = async () => {
    await service.check('dp-1', row.semanticsDraftVersion as number);
    for (let i = 0; i < 50; i += 1) {
      const draft = await service.draft('dp-1');
      if (draft.check?.status !== 'running') return draft;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error('the check did not end');
  };
  return { service, row, asked, released, queries, checked };
}

const cheaper = (): ProductSemantics => {
  const semantics = structuredClone(PUBLISHED);
  semantics.metrics[0].unit = 'EUR';
  return semantics;
};

describe('a question', () => {
  it('goes to the worker with the tables it needs and no others', async () => {
    const h = setup();
    await h.service.query('dp-1', { metrics: ['revenue'] });
    expect(h.asked[0]).toMatchObject({
      version: '2.0.0',
      tables: ['products.sales.orders'],
      metricQuery: { metrics: ['orders.revenue'] },
    });
    await h.service.query('dp-1', {
      metrics: ['orders.revenue'],
      groupBy: [{ column: 'shops.region' }],
    });
    expect(h.asked[1].tables).toEqual([
      'products.sales.orders',
      'products.sales.shops',
    ]);
  });

  it('with an unknown name is refused in the caller’s words', async () => {
    const h = setup();
    await h.service.query('dp-1', { metrics: ['profit'] });
    await h.service.query('dp-1', {
      metrics: ['revenue'],
      filters: [{ column: 'people.age', op: 'gt', values: [3] }],
    });
    expect(h.asked.map((entry) => entry.refused)).toMatchObject([
      { code: 'metric_not_found', details: { name: 'profit' } },
      { code: 'metric_not_found', details: { name: 'people.age' } },
    ]);
  });

  it('about an old version reads its kept tables', async () => {
    const h = setup({
      oldPorts: [
        {
          id: 'copy',
          portName: 'orders_v1_0_0',
          versionId: 'v1',
          backingAssetId: 'asset-copy',
          columns: [],
        },
      ],
    });
    await h.service.query('dp-1', { metrics: ['revenue'], version: '1.0.0' });
    expect(h.asked[0]).toMatchObject({
      version: '1.0.0',
      tables: ['products.sales.orders_v1_0_0'],
      metricQuery: { model: { tables: [{ name: 'orders' }] } },
    });
    await expect(
      setup().service.query('dp-1', { metrics: ['revenue'], version: '1.0.0' }),
    ).rejects.toMatchObject({ response: { code: 'VERSION_RETIRED' } });
  });
});

describe('what a reader sees', () => {
  it('hides how a metric is worked out, and the column, when one is hidden', async () => {
    const h = setup({ masks: [{ column: 'amount', action: 'hide' }] });
    const seen = await h.service.metrics('dp-1');
    expect(seen.metrics[0]).toMatchObject({
      label: 'Revenue',
      calculation: null,
      sql: null,
      readiness: { state: 'refused', code: 'metric_hidden_column' },
    });
    expect(JSON.stringify(seen)).not.toContain('amount');
  });

  it('shows everything else in clear', async () => {
    const seen = await setup().service.metrics('dp-1');
    expect(seen.metrics[0]).toMatchObject({
      reference: 'orders.revenue',
      sql: 'SUM(amount)',
      readiness: { state: 'ready' },
    });
    expect(seen.metrics[0].splitBy.sort()).toEqual(['orders', 'shops']);
  });

  it('takes a hash of spoiled values for spoiled', () => {
    const port = openPort(
      {
        masks: [
          { column: 'a', action: 'mask', mask: 'hash' },
          { column: 'b', action: 'mask', mask: 'redact' },
          { column: 'c', action: 'hide' },
        ],
      },
      ['a', 'c'].map((column) => ({ column, action: 'mask', mask: 'null' })),
    );
    expect(['a', 'b', 'c', 'd'].map(port.stateOf)).toEqual([
      'null',
      'redact',
      'hidden',
      'clear',
    ]);
  });
});

describe('the draft', () => {
  it('is published once it was checked, with what the check found', async () => {
    const h = setup({ draft: cheaper() });
    await expect(
      h.service.publish('dp-1', { draftVersion: 3 }),
    ).rejects.toMatchObject({ response: { code: 'METRICS_NOT_CHECKED' } });
    const draft = await h.checked();
    expect(draft.check).toMatchObject({
      status: 'passed',
      current: true,
      metrics: [{ id: 'm', value: '12.50', valueHidden: false }],
    });
    expect(draft.next).toMatchObject({ version: '3.0.0', bump: 'major' });
    await h.service.publish('dp-1', { draftVersion: 3 });
    expect(h.released[0].semantics.metrics[0]).toMatchObject({
      unit: 'EUR',
      sql: 'SUM(amount)',
      uses: PUBLISHED.metrics[0].uses,
    });
    expect((await h.service.draft('dp-1')).hasDraft).toBe(false);
  });

  it('says which groups would get no number', async () => {
    const h = setup({ draft: cheaper() });
    expect((await h.checked()).check?.groups).toEqual([
      { id: 'clear', name: 'The group:clear', without: [] },
      { id: 'masked', name: 'The group:masked', without: ['m'] },
    ]);
  });

  it('counts groups with what this check found out about the keys', async () => {
    // A hashed text key is as good as a clear one once the check said so.
    const draft = cheaper();
    draft.tables.orders.keyChecked = null;
    const groupMasks = [{ column: 'id', action: 'mask', mask: 'hash' }];
    const groups = async (counts?: Row) =>
      (await setup({ draft, groupMasks, counts }).checked()).check?.groups[1];
    expect(await groups()).toMatchObject({ id: 'masked', without: [] });
    expect(await groups({ hashed: 9 })).toMatchObject({ without: ['m'] });
  });

  it('keeps what other tools wrote about it when it is published', async () => {
    const extensions = [{ vendor_name: 'dbt', data: { group: 'sales' } }];
    const h = setup({ draft: { ...cheaper(), extensions } });
    await h.checked();
    await h.service.publish('dp-1', { draftVersion: 3 });
    expect(h.released[0].semantics.extensions).toEqual(extensions);
  });

  it('keeps the answer of the last check when two overlap', async () => {
    const h = setup({ draft: cheaper() });
    await h.service.check('dp-1', 3);
    const first = h.row.semanticsDraft.check.id as string;
    // Somebody else's, started before the first one ended.
    h.row.semanticsDraft.check = {
      ...h.row.semanticsDraft.check,
      id: 'later',
    };
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(first).not.toBe('later');
    expect(h.row.semanticsDraft.check).toMatchObject({
      id: 'later',
      status: 'running',
    });
  });

  it('needs a new check once a table or the draft changed', async () => {
    const h = setup({ draft: cheaper() });
    await h.checked();
    h.row.outputPorts[0].revision = 2;
    await expect(
      h.service.publish('dp-1', { draftVersion: 3 }),
    ).rejects.toMatchObject({ response: { code: 'METRICS_NOT_CHECKED' } });
    h.row.outputPorts[0].revision = 1;
    await h.service.saveDraft('dp-1', {
      draftVersion: 3,
      semantics: cheaper() as never,
    });
    expect((await h.service.draft('dp-1')).check?.current).toBe(false);
    await expect(
      h.service.saveDraft('dp-1', { draftVersion: 3, semantics: {} }),
    ).rejects.toMatchObject({ response: { code: 'DRAFT_CHANGED' } });
  });

  it.each([
    ['served', null],
    // Nobody can read that one any more: it can be published again.
    ['retired', '4.0.0'],
  ])('that equals a %s version', async (status, next) => {
    const { service } = setup({
      draft: cheaper(),
      versions: [{ version: '3.0.0', status, semanticsSnapshot: cheaper() }],
    });
    expect((await service.draft('dp-1')).next?.version ?? null).toBe(next);
  });

  it('shows the values of a check only to who ran it', async () => {
    const h = setup({ draft: cheaper() });
    await h.checked();
    h.row.semanticsDraft.check.by = 'user:someone';
    expect((await h.service.draft('dp-1')).check?.metrics).toEqual([
      { id: 'm', sql: 'SUM(amount)', value: null, valueHidden: true },
    ]);
  });

  it.each([
    ['key_not_unique', { counts: { different: 9 } }],
    ['key_empty', { counts: { empty: 1, different: 9, hashed: 9 } }],
    ['link_no_match', { counts: { matched: 0 } }],
    ['needs_all_rows', { rowFilter: true }],
    [
      'needs_clear',
      { masks: [{ column: 'id', action: 'mask', mask: 'hash' }] },
    ],
    [
      'needs_clear',
      {
        metrics: { run: { status: 'ERROR', error: { code: 'metric_masked' } } },
      },
    ],
    [
      'calculation',
      {
        metrics: {
          run: { status: 'ERROR', error: { code: 'metric_formula' } },
        },
      },
    ],
  ])('is not published with %s', async (code, options) => {
    const h = setup({ draft: cheaper(), ...options });
    const { check } = await h.checked();
    expect(check?.status).toBe('failed');
    expect(check?.problems.map((problem) => problem.code)).toContain(code);
    await expect(
      h.service.publish('dp-1', { draftVersion: 3 }),
    ).rejects.toMatchObject({ response: { code: 'METRICS_NOT_CHECKED' } });
  });

  it('accepts a key that meets another when hashed, and says so', async () => {
    const h = setup({ draft: cheaper(), counts: { hashed: 9 } });
    const { check } = await h.checked();
    expect(check?.status).toBe('passed');
    expect(check?.tables.every((table) => !table.hashSafe)).toBe(true);
    expect(check?.links).toEqual([
      { id: 'l', rows: 10, matched: 10, hashSafe: false },
    ]);
  });

  it('asks nothing while names are missing', async () => {
    const draft = cheaper();
    draft.metrics[0].name = 'Not a name';
    const h = setup({ draft });
    expect((await h.checked()).check?.status).toBe('failed');
    expect(h.queries).toEqual([]);
  });
});

describe('the queries of a check', () => {
  const table = {
    columns: [
      { name: 'id', type: 'INTEGER' },
      { name: 'Na"me', type: 'VARCHAR' },
    ],
    sqlName: ['products', 'sales', 'orders'] as [string, string, string],
  };

  it('count keys as they are and as the hash mask takes them', () => {
    const sql = keyCounts(table, ['id', 'Na"me']);
    expect(sql).toContain('count(DISTINCT (t."id", t."Na""me"))');
    expect(sql).toContain(
      '(CAST(t."id" AS VARCHAR), lower(trim(CAST(t."Na""me" AS VARCHAR))))',
    );
    expect(sql).toContain('FROM products.sales.orders AS t');
  });

  it('count the rows a link finds', () => {
    const sql = linkCounts(table, table, {
      fromColumns: ['id'],
      toColumns: ['id'],
    });
    expect(sql).toContain('ON a."id" = b."id"');
    expect(sql).toContain('WHERE a."id" IS NOT NULL');
  });
});

it('suggests a count and sums of amounts, not of numbers that name things', () => {
  const type = 'INTEGER';
  expect(
    firstMetrics(
      {
        id: 'p',
        portName: 'order_lines',
        displayName: 'Order lines',
        columns: [
          { name: 'line_id', type },
          { name: 'year', type },
          { name: 'netAmount', type: 'DOUBLE' },
          { name: 'status', type: 'VARCHAR' },
          { name: 'shop', type },
        ],
      },
      ['shop'],
    ).map(({ name, label }) => [name, label]),
  ).toEqual([
    ['order_lines_count', 'Order lines'],
    ['net_amount', 'Net amount'],
  ]);
});

describe('a proposal', () => {
  const orders = {
    name: 'orders_total',
    label: 'Orders',
    description: 'All orders.',
    table: 'orders',
    aggregation: 'count_rows' as const,
  };
  const worked = {
    run: {
      status: 'SUCCESS',
      metricQuery: { columns: [{ name: 'n', of: 'orders.orders_total' }] },
    },
    row: { n: 10 },
    explained: [],
  };

  it('of an agent is worked out, then waits in the draft', async () => {
    const { service, row, released } = setup({ metrics: worked });
    expect(await service.propose('dp-1', { metrics: [orders] })).toMatchObject({
      saved: true,
      wrong: [],
      open: [],
      values: [{ name: 'orders_total', value: 10 }],
    });
    expect(
      (row.semanticsDraft as Row).semantics.metrics.map(
        (metric: Row) => metric.name,
      ),
    ).toEqual(['revenue', 'orders_total']);
    expect(row.semantics).toBe(PUBLISHED);
    expect(released).toEqual([]);
  });

  it('that cannot be calculated is not saved, and says why', async () => {
    const { service, row } = setup({
      metrics: {
        run: {
          status: 'FAILED',
          error: { code: 'metric_formula', message: 'No column nett.' },
        },
        row: {},
        explained: [],
      },
    });
    const { saved, wrong } = await service.propose('dp-1', {
      metrics: [{ ...orders, aggregation: null, formula: 'SUM(nett)' }],
    });
    expect(saved).toBe(false);
    expect(wrong).toEqual(['Orders cannot be calculated. No column nett.']);
    expect(row.semanticsDraft).toBeNull();
  });

  it('of an agent never changes a published metric; a person may', async () => {
    const change = {
      metrics: [{ ...orders, name: 'revenue', label: 'Turnover' }],
    };
    const { service, row } = setup({ metrics: worked });
    expect(await service.propose('dp-1', change)).toMatchObject({
      saved: false,
      wrong: [expect.stringContaining('Only a person changes it')],
    });
    await service.applyProposal('dp-1', change, 3);
    expect((row.semanticsDraft as Row).semantics.metrics).toMatchObject([
      { id: 'm', label: 'Turnover' },
    ]);
  });

  it('that somebody sees too little to check is saved and marked so', async () => {
    const { service } = setup({ rowFilter: true, metrics: worked });
    const { saved, open } = await service.propose('dp-1', {
      metrics: [orders],
    });
    expect(saved).toBe(true);
    expect(open).toEqual([expect.stringContaining('only some rows')]);
  });

  it('is only tried out for the chat', async () => {
    const { service, row } = setup({ metrics: worked });
    expect(
      await service.tryProposal('dp-1', { metrics: [orders] }),
    ).toMatchObject({ wrong: [], values: [{ value: 10 }] });
    expect(row.semanticsDraft).toBeNull();
  });
});

describe('business objects in the tables', () => {
  const property = (id: string, more: Row = {}) => ({
    id,
    name: id,
    label: id.toUpperCase(),
    description: null,
    valueTermId: null,
    value: null,
    identifies: false,
    ...more,
  });
  const SHOP = {
    term: {
      id: 't-shop',
      key: 'shop',
      term: 'Shop',
      aliases: [],
      status: 'APPROVED',
    },
    properties: [
      property('number', { identifies: true, description: 'Its number.' }),
      property('region'),
    ],
  };
  const holding = (properties: Record<string, string>): ProductSemantics => {
    const semantics = structuredClone(PUBLISHED);
    semantics.tables.shops.holds = { termKey: 'shop', properties };
    return semantics;
  };
  const whole = holding({ number: 'shop', region: 'region' });

  it('name the columns for readers and say where an object is', async () => {
    const h = setup({ published: whole, objects: [SHOP] });
    const { tables } = await h.service.metrics('dp-1');
    expect(tables[1].holds).toMatchObject({ termKey: 'shop', term: 'Shop' });
    expect(tables[1].columns[0]).toMatchObject({
      label: 'NUMBER',
      description: 'Its number.',
    });
    expect(tables[0].holds).toBeNull();
    expect(await h.service.heldObjects('shop')).toMatchObject([
      {
        product: { slug: 'sales' },
        table: { name: 'shops', sqlName: 'products.sales.shops' },
        properties: [
          { name: 'number', column: 'shop' },
          { name: 'region', column: 'region' },
        ],
      },
    ]);
    expect(await h.service.heldObjects('order')).toEqual([]);
  });

  it('never name a hidden column', async () => {
    const h = setup({
      published: (() => {
        const semantics = structuredClone(PUBLISHED);
        semantics.tables.orders.holds = {
          termKey: 'shop',
          properties: { number: 'id', region: 'amount' },
        };
        return semantics;
      })(),
      objects: [SHOP],
      masks: [{ column: 'amount', action: 'hide' }],
    });
    const held = await h.service.heldObjects();
    expect(held[0].properties.map((p) => p.name)).toEqual(['number']);
    expect(JSON.stringify(held)).not.toContain('amount');
  });

  it('keep the owner’s own words for a column', async () => {
    const semantics = structuredClone(whole);
    semantics.tables.shops.columns = { shop: { label: 'Branch' } };
    const h = setup({ published: semantics, objects: [SHOP] });
    expect(
      (await h.service.metrics('dp-1')).tables[1].columns[0],
    ).toMatchObject({ label: 'Branch', description: 'Its number.' });
  });

  it('are published as a patch, once what identifies them has a column', async () => {
    const h = setup({ draft: holding({ region: 'region' }), objects: [SHOP] });
    const failed = await h.checked();
    expect(failed.check?.status).toBe('failed');
    expect(failed.check?.problems.map((p) => p.code)).toEqual([
      'object_column_missing',
    ]);
    // The numbers were still worked out: nothing is wrong with them.
    expect(failed.check?.metrics).toHaveLength(1);
    const saved = await h.service.saveDraft('dp-1', {
      draftVersion: failed.draftVersion,
      semantics: whole as unknown as Row,
    });
    expect(saved.next?.bump).toBe('patch');
    const passed = await h.checked();
    expect(passed.check?.status).toBe('passed');
    await h.service.publish('dp-1', { draftVersion: passed.draftVersion });
    expect(h.released[0].semantics.tables.shops.holds.termKey).toBe('shop');
  });

  it('that are gone from the glossary since the check stop a release', async () => {
    const objects: Row[] = [SHOP];
    const h = setup({ draft: whole, objects });
    const passed = await h.checked();
    objects.length = 0;
    await expect(
      h.service.publish('dp-1', { draftVersion: passed.draftVersion }),
    ).rejects.toThrow('no approved business object');
    expect(h.released).toEqual([]);
  });

  it('are suggested from the terms of the columns', async () => {
    const h = setup({
      objects: [
        {
          ...SHOP,
          properties: [
            property('number', { identifies: true, valueTermId: 't-no' }),
          ],
        },
      ],
      columnTerms: [
        { assetId: 'asset-shops', columnName: 'Shop', termId: 't-no' },
      ],
    });
    expect((await h.service.suggestions('dp-1')).holds).toEqual([
      {
        table: 'shops',
        termKey: 'shop',
        term: 'Shop',
        properties: { number: 'shop' },
      },
    ]);
  });
});
