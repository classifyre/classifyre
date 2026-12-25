import { WorkflowEnginesService } from './workflow-engines.service';

const spark = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Spark ${id}`,
  type: 'SPARK_CONNECT',
  config: {
    type: 'SPARK_CONNECT',
    required: { address: 'spark.company.com:443', spark_version: '4.3.0' },
    masked: { token: 'enc:secret' },
    ...over,
  },
});

function setup(
  sources: { id: string; type: string }[],
  scope: { all?: boolean; sourceIds?: string[] } = {},
) {
  const prisma = {
    source: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve(
          sources.filter(({ type }) => where.type.in.includes(type)),
        ),
      ),
      findUnique: jest.fn(({ where }) =>
        Promise.resolve(sources.find(({ id }) => id === where.id) ?? null),
      ),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new WorkflowEnginesService(
    prisma as never,
    {
      scope: () =>
        Promise.resolve({
          all: scope.all ?? false,
          sourceIds: new Set(scope.sourceIds ?? []),
        }),
    } as never,
    {
      decryptMaskedConfig: (config: { masked?: { token?: string } }) => ({
        ...config,
        masked: { token: config.masked?.token?.replace('enc:', '') },
      }),
    } as never,
    {
      current: () => ({ ref: 'user:ada@workflow:w1', via: 'WORKFLOW' }),
    } as never,
    audit as never,
  );
  return Object.assign(service, { recorded: audit.record });
}

const w1 = { id: 'w1', name: 'Totals' };

describe('WorkflowEnginesService', () => {
  it('offers the Spark sources somebody has query access to', async () => {
    const sources = [spark('a'), spark('b'), { ...spark('c'), type: 'MYSQL' }];
    const ids = async (scope: object) =>
      (await setup(sources, scope).usable()).map(({ id }) => id);
    expect(await ids({ sourceIds: ['b', 'c'] })).toEqual(['b']);
    expect(await ids({ all: true })).toEqual(['a', 'b']);
    expect(await ids({})).toEqual([]);
  });

  it('never shows the token', async () => {
    const [engine] = await setup([spark('a')], { all: true }).usable();
    expect(engine).toEqual({
      id: 'a',
      name: 'Spark a',
      type: 'SPARK_CONNECT',
      address: 'spark.company.com:443',
    });
  });

  it('opens the sign-in for a run, with TLS unless it was switched off', async () => {
    const service = setup(
      [
        spark('a'),
        spark('b', {
          masked: {},
          optional: {
            connection: { use_tls: false, databricks_cluster_id: '0123-x' },
          },
        }),
      ],
      { all: true },
    );
    expect(await service.connection('a', w1)).toEqual({
      address: 'spark.company.com:443',
      version: '4.3.0',
      token: 'secret',
      useTls: true,
      caCertificate: null,
      databricksClusterId: null,
    });
    expect(await service.connection('b', w1)).toMatchObject({
      useTls: false,
      databricksClusterId: '0123-x',
    });
  });

  it.each([
    [
      'a token without TLS',
      { optional: { connection: { use_tls: false } } },
      'A token needs TLS',
    ],
    [
      'an address no server has',
      { required: { address: '169.254.1.1:80', spark_version: '4.3.0' } },
      'cannot be the address',
    ],
  ])('gives nothing out for %s', async (_what, config, message) => {
    const service = setup([spark('a', config)], { all: true });
    await expect(service.connection('a', w1)).rejects.toThrow(message);
    expect(service.recorded).not.toHaveBeenCalled();
  });

  it('leaves an entry on the source for every sign-in given out', async () => {
    const service = setup([spark('a'), spark('b')], { sourceIds: ['a'] });
    await service.connection('a', w1);
    await expect(service.connection('b', w1)).rejects.toThrow();
    expect(service.recorded).toHaveBeenCalledTimes(1);
    const [event] = service.recorded.mock.calls[0];
    expect(event).toMatchObject({
      operation: 'sources.run-workflow',
      entityType: 'sources',
      entityId: 'a',
      changes: [{ field: 'workflow', to: 'Totals' }],
    });
    expect(JSON.stringify(event)).not.toContain('secret');
  });

  it('refuses a source that is gone, holds data, or is closed to the owner', async () => {
    const service = setup([spark('a'), { ...spark('m'), type: 'MYSQL' }], {
      sourceIds: ['m'],
    });
    await expect(service.connection('x', w1)).rejects.toThrow('is gone');
    await expect(service.connection('m', w1)).rejects.toThrow('is gone');
    await expect(service.connection('a', w1)).rejects.toThrow(
      'no query access',
    );
    await expect(service.assertUsable('m')).rejects.toThrow('cannot run');
  });
});
