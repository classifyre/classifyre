import { metricsForAgent, registerMetricMcpTools } from './metrics-mcp-tools';
import type { ProductMetricsDto } from './product-semantics.dto';

type Row = Record<string, any>;

const metric = (name: string, more: Row = {}) => ({
  id: name,
  reference: `orders.${name}`,
  name,
  label: name.replaceAll('_', ' '),
  description: '',
  table: 'p1',
  unit: 'EUR',
  format: 'currency',
  decimals: 2,
  betterWhen: 'higher',
  termId: null,
  calculation: null,
  sql: null,
  readiness: { state: 'ready' },
  splitBy: ['p1'],
  ...more,
});
const table = (id: string, name: string) => ({
  id,
  name,
  label: name,
  sqlName: `products.sales.${name}`,
  assetId: id,
  access: 'readable',
  rowFiltered: false,
  key: ['id'],
  timeColumn: null,
  columns: [
    { name: 'region', type: 'VARCHAR', canGroup: true, mask: null },
    { name: 'mail', type: 'VARCHAR', canGroup: false, mask: 'redact' },
  ],
});
const published = (...metrics: Row[]) =>
  ({
    version: '2.0.0',
    isMain: true,
    mayEdit: false,
    tables: [table('p1', 'orders'), table('p2', 'returns')],
    links: [],
    metrics,
  }) as unknown as ProductMetricsDto;

function setup(service: Row, signedIn = true) {
  const tools = new Map<string, (args: Row) => Promise<Row>>();
  registerMetricMcpTools(
    {
      registerTool: (name: string, _: unknown, run: never) =>
        tools.set(name, run),
    },
    service as never,
    () => {
      if (!signedIn) throw new Error('use a token of yours');
    },
  );
  return async (name: string, args: Row) => {
    const answer = await tools.get(name)!(args);
    return {
      isError: answer.isError === true,
      ...(JSON.parse(answer.content[0].text as string) as Row),
    } as Row;
  };
}

describe('list_metrics', () => {
  it('says why there is no number, and names no hidden column', () => {
    const { metrics } = metricsForAgent(
      published(
        metric('a', { readiness: { state: 'ready_filtered' } }),
        metric('b', {
          readiness: {
            state: 'refused',
            code: 'metric_masked',
            column: 'mail',
          },
        }),
        metric('c', {
          readiness: { state: 'refused', code: 'metric_hidden_column' },
        }),
      ),
    );
    expect(metrics[0]).toMatchObject({
      usable: true,
      note: expect.stringContaining('Only the rows shared with you'),
    });
    expect(metrics[1].why).toContain('mail is masked');
    expect(metrics[2].why).toBe('It needs a column you may not see.');
  });

  it('finds the best fit over all products, with the tables it reaches', async () => {
    const call = setup({
      allMetrics: () =>
        Promise.resolve([
          {
            product: { id: '1', slug: 'other', name: 'Other' },
            metrics: published(metric('gross_revenue')),
          },
          {
            product: { id: '2', slug: 'sales', name: 'Sales' },
            metrics: published(metric('net_revenue'), metric('orders')),
          },
        ]),
    });
    const { found, dataProducts } = await call('list_metrics', {
      search: 'net revenue',
    });
    expect(found).toBe(2);
    expect(dataProducts.map((one: Row) => one.slug)).toEqual([
      'sales',
      'other',
    ]);
    expect(dataProducts[0].metrics).toHaveLength(1);
    expect(dataProducts[0].tables.map((one: Row) => one.name)).toEqual([
      'orders',
    ]);
    expect(dataProducts[0].tables[0].columns).toEqual([
      { name: 'orders.region', type: 'VARCHAR' },
      {
        name: 'orders.mail',
        type: 'VARCHAR',
        groupBy: false,
        mask: 'redact',
        filter: false,
      },
    ]);
  });
});

describe('query_metrics', () => {
  const run = {
    id: 'r',
    status: 'SUCCESS',
    sql: 'SELECT 1',
    error: null,
    rowCount: 1,
    truncated: false,
    scans: [],
    masks: [],
    rowFilters: [],
    metricQuery: {
      version: '2.0.0',
      columns: [{ name: 'net_revenue', kind: 'metric' }],
      notes: [{ code: 'row_filtered', tables: ['orders'] }],
    },
  };

  it('answers with rows and tells the agent to pass the row rule on', async () => {
    const queryAndRead = jest.fn(() =>
      Promise.resolve({ run, columns: [], rows: [{ net_revenue: 5 }] }),
    );
    const answer = await setup({ queryAndRead })('query_metrics', {
      dataProductId: 'sales',
      metrics: ['orders.net_revenue'],
      maxRows: 7,
    });
    expect(queryAndRead).toHaveBeenCalledWith(
      'sales',
      { metrics: ['orders.net_revenue'] },
      7,
    );
    expect(answer).toMatchObject({
      isError: false,
      rows: [{ net_revenue: 5 }],
      notes: [{ message: expect.stringContaining('Say so') }],
    });
  });

  it('reports a refusal as an error with its reason', async () => {
    const answer = await setup({
      queryAndRead: () =>
        Promise.resolve({
          run: {
            ...run,
            status: 'FAILED',
            error: { code: 'metric_masked', message: 'mail is masked' },
          },
          columns: [],
          rows: [],
        }),
    })('query_metrics', { dataProductId: 'sales', metrics: ['x'] });
    expect(answer).toMatchObject({
      isError: true,
      error: { code: 'metric_masked' },
    });
  });

  it('needs a person', async () => {
    await expect(
      setup({}, false)('query_metrics', { dataProductId: 's', metrics: ['x'] }),
    ).rejects.toThrow('a token of yours');
  });
});

describe('propose_metrics', () => {
  it('says what is wrong, or that the draft waits for a person', async () => {
    const answers = [
      { saved: false, wrong: ['No table x.'], open: [], values: [] },
      {
        saved: true,
        wrong: [],
        open: [],
        values: [{ name: 'a', value: 1 }],
        draft: { draftVersion: 4 },
      },
    ];
    const call = setup({ propose: () => Promise.resolve(answers.shift()) });
    expect(
      await call('propose_metrics', { dataProductId: 's', metrics: [] }),
    ).toMatchObject({ isError: true, saved: false, wrong: ['No table x.'] });
    expect(
      await call('propose_metrics', { dataProductId: 's', metrics: [] }),
    ).toMatchObject({
      saved: true,
      next: expect.stringContaining('publish'),
    });
  });
});
