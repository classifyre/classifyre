import { CliRunnerService } from './cli-runner.service';

/**
 * Which files a scan of a workflow's results reads, and who may start one.
 * Before, any scan of the source took the run that was being checked: one
 * started by hand could look at results nobody had published.
 */
describe('a scan of the results of a workflow', () => {
  const file = (key: string) => ({
    name: 'totals',
    key,
    bytes: 9,
    rowCount: 1,
    columns: [],
  });
  const runs = [
    { id: 'checked', status: 'CHECKING', runnerId: 'its-scan' },
    { id: 'published', status: 'SUCCESS', runnerId: 'older-scan' },
  ].map((run) => ({ ...run, workflowId: 'wf', outputs: [file(run.id)] }));

  const build = (
    published: string | null = 'published',
    locate: (key: string) => object = (key) => ({
      kind: 'file',
      uri: `link:${key}`,
    }),
  ) => {
    const matches = (where: Record<string, unknown>) =>
      runs.filter((run) =>
        Object.entries(where).every(
          ([key, value]) => run[key as keyof typeof run] === value,
        ),
      );
    const prisma = {
      workflow: {
        findUnique: () =>
          Promise.resolve({ id: 'wf', publishedRunId: published }),
      },
      workflowRun: {
        findFirst: ({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(matches(where)[0] ?? null),
        findUnique: ({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(matches(where)[0] ?? null),
        count: ({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(matches(where).length),
      },
    };
    const service = Object.create(CliRunnerService.prototype) as {
      withWorkflowFiles: (
        sourceId: string,
        recipe: object,
        runnerId: string | null,
      ) => Promise<unknown>;
      assertResultsScan: (
        tx: unknown,
        sourceId: string,
        results?: object,
      ) => Promise<void>;
    };
    Object.assign(service, {
      prisma,
      workflowResults: {
        locate: (key: string) => Promise.resolve(locate(key)),
      },
    });
    return { service, prisma };
  };

  it('reads the run that waits for this very scan, else the published one', async () => {
    const { service } = build();
    const read = async (runnerId: string | null) =>
      JSON.stringify(await service.withWorkflowFiles('src', {}, runnerId));
    expect(await read('its-scan')).toContain('link:checked');
    expect(await read('another')).toContain('link:published');
    expect(await read(null)).toContain('link:published');
  });

  it('reads tables with the sign-in of their database, kept with the secrets', async () => {
    const place = { database: 'd', schema: 's', table: 't' };
    const { service } = build('published', () => ({
      kind: 'table',
      place,
      sourceId: 'pg',
      recipe: {
        type: 'POSTGRESQL',
        required: { host: 'db' },
        masked: { password: 'p' },
        detectors: [],
      },
    }));
    expect(
      await service.withWorkflowFiles('src', { type: 'WORKFLOW' }, 'its-scan'),
    ).toMatchObject({
      type: 'WORKFLOW',
      required: {
        files: [{ name: 'totals', table: place, size: 9, version: 'checked' }],
        storage: { type: 'POSTGRESQL', required: { host: 'db' } },
      },
      masked: { password: 'p' },
    });
  });

  it('is started by the workflow alone', async () => {
    const { service, prisma } = build();
    await expect(service.assertResultsScan(prisma, 'src')).rejects.toThrow(
      /Its owner scans them/,
    );
    await expect(
      service.assertResultsScan(prisma, 'src', { checksRunId: 'checked' }),
    ).resolves.toBeUndefined();
  });

  it('waits by hand while a run is being checked, and needs a published one', async () => {
    const { service, prisma } = build();
    await expect(service.assertResultsScan(prisma, 'src', {})).rejects.toThrow(
      /Wait for that scan/,
    );
    const none = build(null);
    await expect(
      none.service.assertResultsScan(none.prisma, 'src', {}),
    ).rejects.toThrow(/run it first/);
  });
});
