import { KubernetesCliJobService } from './kubernetes-cli-job.service';
import type { InstanceSettingsService } from '../instance-settings.service';
import { InternalApiKeyService } from '../internal-api-key.service';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

jest.mock('@kubernetes/client-node', () => ({
  KubeConfig: class {
    loadFromFile() {}
    loadFromCluster() {}
    makeApiClient() {
      return {};
    }
  },
  BatchV1Api: class {},
  CoreV1Api: class {},
}));

function mockInstanceSettings(): InstanceSettingsService {
  return {
    getUserHfToken: jest.fn().mockResolvedValue(null),
  } as unknown as InstanceSettingsService;
}

describe('KubernetesCliJobService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.K8S_JOBS_ENABLED = '0';
    delete process.env.CLASSIFYRE_K8S_JOBS_ENABLED;
    delete process.env.K8S_CLI_JOB_CLEANUP_POLICY;
    delete process.env.CLASSIFYRE_K8S_CLI_JOB_CLEANUP_POLICY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function makeService(cleanupPolicy: 'none' | 'failed' | 'always') {
    process.env.K8S_CLI_JOB_CLEANUP_POLICY = cleanupPolicy;
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const batchApi = {
      deleteNamespacedJob: jest.fn().mockResolvedValue(undefined),
    };
    Object.defineProperty(service as any, 'batchApi', {
      value: batchApi,
      configurable: true,
    });
    return { service, batchApi };
  }

  function mockRunJobInternals(
    service: any,
    completion: { succeeded: boolean; exitCode?: number; output?: string },
  ) {
    jest.spyOn(service, 'loadTemplate').mockResolvedValue({});
    jest.spyOn(service, 'buildJobFromTemplate').mockReturnValue({
      metadata: {
        name: 'classifyre-extract-test-abc123',
        namespace: 'classifyre-dev',
      },
      spec: {
        template: {
          spec: {
            containers: [{ name: 'cli' }],
          },
        },
      },
    });
    jest.spyOn(service, 'createJob').mockResolvedValue(undefined);
    jest.spyOn(service, 'waitForJobCompletion').mockResolvedValue({
      output: 'job logs',
      ...completion,
    });
  }

  it('cleans up failed jobs when cleanup policy is failed', async () => {
    const { service, batchApi } = makeService('failed');
    mockRunJobInternals(service, { succeeded: false, exitCode: 2 });

    const result = await (service as any).runJob({
      sourceId: 'source-1',
      recipe: { type: 'POSTGRESQL' },
      mode: 'extract',
      runnerId: 'runner-1',
    });

    expect(result).toEqual({
      exitCode: 2,
      output: 'job logs',
      jobName: 'classifyre-extract-test-abc123',
      namespace: 'classifyre-dev',
    });
    expect(batchApi.deleteNamespacedJob).toHaveBeenCalledWith({
      name: 'classifyre-extract-test-abc123',
      namespace: 'classifyre-dev',
      propagationPolicy: 'Background',
    });
    expect((service as any).runningJobsByRunnerId.size).toBe(0);
  });

  it('keeps successful jobs when cleanup policy is failed', async () => {
    const { service, batchApi } = makeService('failed');
    mockRunJobInternals(service, { succeeded: true, exitCode: 0 });

    const result = await (service as any).runJob({
      sourceId: 'source-2',
      recipe: { type: 'POSTGRESQL' },
      mode: 'extract',
      runnerId: 'runner-2',
    });

    expect(result.exitCode).toBe(0);
    expect(batchApi.deleteNamespacedJob).not.toHaveBeenCalled();
    expect((service as any).runningJobsByRunnerId.size).toBe(0);
  });

  it('cleans up successful jobs when cleanup policy is always', async () => {
    const { service, batchApi } = makeService('always');
    mockRunJobInternals(service, { succeeded: true, exitCode: 0 });

    await (service as any).runJob({
      sourceId: 'source-3',
      recipe: { type: 'POSTGRESQL' },
      mode: 'test',
    });

    expect(batchApi.deleteNamespacedJob).toHaveBeenCalledTimes(1);
  });

  it('cleans up jobs on runner errors when cleanup policy is failed', async () => {
    const { service, batchApi } = makeService('failed');
    jest.spyOn(service as any, 'loadTemplate').mockResolvedValue({});
    jest.spyOn(service as any, 'buildJobFromTemplate').mockReturnValue({
      metadata: {
        name: 'classifyre-extract-test-err999',
        namespace: 'classifyre-dev',
      },
      spec: {
        template: {
          spec: {
            containers: [{ name: 'cli' }],
          },
        },
      },
    });
    jest.spyOn(service as any, 'createJob').mockResolvedValue(undefined);
    jest
      .spyOn(service as any, 'waitForJobCompletion')
      .mockRejectedValue(new Error('timeout'));

    await expect(
      (service as any).runJob({
        sourceId: 'source-4',
        recipe: { type: 'POSTGRESQL' },
        mode: 'extract',
        runnerId: 'runner-4',
      }),
    ).rejects.toThrow('timeout');

    expect(batchApi.deleteNamespacedJob).toHaveBeenCalledWith({
      name: 'classifyre-extract-test-err999',
      namespace: 'classifyre-dev',
      propagationPolicy: 'Background',
    });
    expect((service as any).runningJobsByRunnerId.size).toBe(0);
  });

  it('streams Kubernetes job log deltas while waiting for completion', async () => {
    process.env.K8S_JOBS_ENABLED = '1';
    process.env.K8S_CLI_JOB_POLL_INTERVAL_MS = '1';

    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    ) as any;
    const batchApi = {
      readNamespacedJob: jest
        .fn()
        .mockResolvedValueOnce({ body: { status: {} } })
        .mockResolvedValueOnce({ body: { status: { succeeded: 1 } } }),
    };
    Object.defineProperty(service, 'batchApi', {
      value: batchApi,
      configurable: true,
    });

    jest
      .spyOn(service, 'readJobLogs')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('line 1\n')
      .mockResolvedValueOnce('line 1\nline 2\n');

    const onLogChunk = jest.fn().mockResolvedValue(undefined);

    const result = await service.waitForJobCompletion(
      'classifyre',
      'job-1',
      onLogChunk,
    );

    expect(result).toEqual({
      succeeded: true,
      exitCode: 0,
      output: 'line 1\nline 2\n',
    });
    expect(onLogChunk).toHaveBeenNthCalledWith(1, 'line 1\n');
    expect(onLogChunk).toHaveBeenNthCalledWith(2, 'line 2\n');
  });

  it('does not re-emit the whole log when a poll reads the pod log as empty', async () => {
    // `readJobLogs` returns '' when findJobPod finds no pod (the Job is between
    // attempts) or when the response carries no Content-Type. Treating that as
    // "the log is now empty" reset the delta cursor, so the next good read
    // looked like a whole new log and every line already stored was appended a
    // second time.
    process.env.K8S_JOBS_ENABLED = '1';
    process.env.K8S_CLI_JOB_POLL_INTERVAL_MS = '1';

    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    ) as any;
    const batchApi = {
      readNamespacedJob: jest
        .fn()
        .mockResolvedValueOnce({ body: { status: {} } })
        .mockResolvedValueOnce({ body: { status: {} } })
        .mockResolvedValueOnce({ body: { status: { succeeded: 1 } } }),
    };
    Object.defineProperty(service, 'batchApi', {
      value: batchApi,
      configurable: true,
    });

    jest
      .spyOn(service, 'readJobLogs')
      .mockResolvedValueOnce('line 1\n')
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce('line 1\nline 2\n')
      .mockResolvedValueOnce('line 1\nline 2\n');

    const onLogChunk = jest.fn().mockResolvedValue(undefined);

    const result = await service.waitForJobCompletion(
      'classifyre',
      'job-1',
      onLogChunk,
    );

    expect(result).toEqual({
      succeeded: true,
      exitCode: 0,
      output: 'line 1\nline 2\n',
    });
    // Each line exactly once, and the empty read contributed nothing.
    expect(onLogChunk.mock.calls.map((call: string[]) => call[0])).toEqual([
      'line 1\n',
      'line 2\n',
    ]);
  });

  it('keeps the delta cursor when a poll reads only part of the log back', async () => {
    // Same failure with a non-empty short read: a truncated response is a prefix
    // of what we already hold, so it must not rewind the cursor either.
    process.env.K8S_JOBS_ENABLED = '1';
    process.env.K8S_CLI_JOB_POLL_INTERVAL_MS = '1';

    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    ) as any;
    Object.defineProperty(service, 'batchApi', {
      value: {
        readNamespacedJob: jest
          .fn()
          .mockResolvedValueOnce({ body: { status: {} } })
          .mockResolvedValueOnce({ body: { status: { succeeded: 1 } } }),
      },
      configurable: true,
    });

    jest
      .spyOn(service, 'readJobLogs')
      .mockResolvedValueOnce('line 1\nline 2\n')
      .mockResolvedValueOnce('line 1\n')
      .mockResolvedValueOnce('line 1\nline 2\nline 3\n');

    const onLogChunk = jest.fn().mockResolvedValue(undefined);

    await service.waitForJobCompletion('classifyre', 'job-1', onLogChunk);

    expect(onLogChunk.mock.calls.map((call: string[]) => call[0])).toEqual([
      'line 1\nline 2\n',
      'line 3\n',
    ]);
  });

  it('ignores transient pod log 400 errors while sandbox container is not yet available', async () => {
    process.env.K8S_JOBS_ENABLED = '1';
    process.env.K8S_CLI_JOB_POLL_INTERVAL_MS = '1';

    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    ) as any;
    const batchApi = {
      readNamespacedJob: jest
        .fn()
        .mockResolvedValueOnce({ body: { status: {} } })
        .mockResolvedValueOnce({ body: { status: { succeeded: 1 } } }),
    };
    Object.defineProperty(service, 'batchApi', {
      value: batchApi,
      configurable: true,
    });

    jest
      .spyOn(service, 'readJobLogs')
      .mockRejectedValueOnce(
        Object.assign(new Error('Unknown API Status Code!'), {
          statusCode: 400,
          message:
            'HTTP-Code: 400 Body: {"message":"container \\"cli\\" in pod \\"sandbox-pod\\" is not available"}',
        }),
      )
      .mockResolvedValueOnce('sandbox output\n')
      .mockResolvedValueOnce('sandbox output\n');

    const onLogChunk = jest.fn().mockResolvedValue(undefined);

    const result = await service.waitForJobCompletion(
      'classifyre',
      'job-1',
      onLogChunk,
    );

    expect(result).toEqual({
      succeeded: true,
      exitCode: 0,
      output: 'sandbox output\n',
    });
    expect(onLogChunk).toHaveBeenCalledWith('sandbox output\n');
  });

  it('defaults cleanup policy to always when not configured', () => {
    delete process.env.K8S_CLI_JOB_CLEANUP_POLICY;
    delete process.env.CLASSIFYRE_K8S_CLI_JOB_CLEANUP_POLICY;

    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    expect((service as any).cleanupPolicy).toBe('always');
  });

  it('builds extract command with REST output flags', () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const command = (service as any).buildJobCommand(
      'extract',
      '/app/apps/cli',
    );

    expect(command).toContain(
      'OUTPUT_REST_URL="${CLASSIFYRE_OUTPUT_REST_URL:?API did not provide a namespaced callback URL}"',
    );
    expect(command).toContain(
      'OUTPUT_BATCH_SIZE="${CLASSIFYRE_OUTPUT_BATCH_SIZE:-20}"',
    );
    expect(command).toContain('--output-type rest');
    expect(command).toContain('--output-rest-url');
    expect(command).toContain('--source-id');
    expect(command).toContain('--runner-id');
    expect(command).toContain('--managed-runner');
  });

  it.each([
    ['extract', 'RECIPE_GZ_B64'],
    ['notebook', 'NOTEBOOK_REQUEST_B64'],
    ['query', 'QUERY_REQUEST_GZ_B64'],
    ['workflow', 'WORKFLOW_REQUEST_GZ_B64'],
    ['test', 'RECIPE_GZ_B64'],
    ['evaluation', 'EVALUATION_DETECTORS_B64'],
  ])(
    'leaves no credentials for notebook code to read in a %s job',
    (mode, request) => {
      const service = new KubernetesCliJobService(
        mockInstanceSettings(),
        new InternalApiKeyService(),
      );
      const command: string = (service as any).buildJobCommand(
        mode,
        '/app/apps/cli',
      );

      // The CLI deletes the request file once read, and replaces the shell,
      // whose environment holds the callback key.
      expect(command).toContain('export CLASSIFYRE_CONSUME_REQUEST_FILE=1');
      expect(command.split('; ').at(-1)).toMatch(/^exec "\$PYTHON_BIN" -m /);
      // What the CLI starts (a fork server, an installer) would inherit it.
      const steps = command.split('; ');
      expect(steps.indexOf(`unset ${request}`)).toBe(
        steps.findIndex((step) => step.includes(`"$${request}"`)) + 1,
      );
    },
  );

  it('injects the complete namespaced callback URL into each extract job', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const job = await (service as any).buildJobFromTemplate(
      {
        apiVersion: 'batch/v1',
        kind: 'Job',
        spec: {
          template: {
            spec: {
              containers: [{ name: 'cli', image: 'cli:latest' }],
            },
          },
        },
      },
      {
        sourceId: 'source-1',
        runnerId: 'runner-1',
        mode: 'extract',
        recipe: { type: 'POSTGRESQL' },
        outputRestUrl: 'http://api.svc/prefix/namespace-id',
      },
    );

    const env = job.spec.template.spec.containers[0].env;
    expect(
      env.find(
        (item: { name: string }) => item.name === 'CLASSIFYRE_OUTPUT_REST_URL',
      )?.value,
    ).toBe('http://api.svc/prefix/namespace-id');
  });

  // GENESIS field report P2: a 3-second connection test waited 6.5 minutes
  // Pending for the 7 GiB an extract requests. Notebook executions are the
  // same shape — short-lived, no corpus — and inherit the same 7 GiB until
  // given their own profile.
  it('gives connection tests and notebook runs a small resource profile, and extracts the template', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const template = () => ({
      apiVersion: 'batch/v1',
      kind: 'Job',
      spec: {
        template: {
          spec: {
            containers: [
              {
                name: 'cli',
                image: 'cli:latest',
                resources: {
                  requests: { memory: '7Gi', cpu: '500m' },
                  limits: { memory: '7Gi', cpu: '4' },
                },
              },
            ],
          },
        },
      },
    });
    const build = (mode: string, recipe: Record<string, unknown> = {}) =>
      (service as any).buildJobFromTemplate(template(), {
        sourceId: 'source-1',
        runnerId: 'runner-1',
        mode,
        recipe: { type: 'CUSTOM', ...recipe },
        outputRestUrl: 'http://api.svc/ns',
      });

    const test = await build('test');
    expect(test.spec.template.spec.containers[0].resources).toEqual({
      requests: { memory: '2Gi', cpu: '250m' },
      limits: { memory: '2Gi', cpu: '1' },
    });
    const notebook = await build('notebook');
    expect(notebook.spec.template.spec.containers[0].resources).toEqual({
      requests: { memory: '2Gi', cpu: '250m' },
      limits: { memory: '2Gi', cpu: '1' },
    });
    const extract = await build('extract');
    expect(
      extract.spec.template.spec.containers[0].resources.limits.memory,
    ).toBe('7Gi');
    // A source that needs more for its test can still say so.
    const raised = await build('test', {
      resources: { requests: { memory: '4Gi' }, limits: { memory: '4Gi' } },
    });
    expect(
      raised.spec.template.spec.containers[0].resources.limits.memory,
    ).toBe('4Gi');
  });

  it('builds file-evaluation command reading input from the mounted volume', () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const command = (service as any).buildJobCommand(
      'evaluation',
      '/app/apps/cli',
    );

    expect(command).toContain('cd /app/apps/cli');
    expect(command).toContain(
      '/evaluation-input/input${EVALUATION_FILE_EXT:-}',
    );
    expect(command).toContain('EVALUATION_DETECTORS_B64');
    expect(command).toContain('base64 -d');
    expect(command).toContain('src.main evaluate-file');
    expect(command).toContain(
      '--detectors-file /tmp/evaluation-detectors.json',
    );
    expect(command).not.toContain('RECIPE_B64');
    expect(command).not.toContain('RECIPE_GZ_B64');
  });

  it('transports evaluation input via an init-container and emptyDir volume', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const detectors = [{ type: 'BUILTIN_EMAIL', enabled: true }];
    const job = await (service as any).buildJobFromTemplate(
      {
        apiVersion: 'batch/v1',
        kind: 'Job',
        spec: {
          template: {
            spec: {
              containers: [
                {
                  name: 'cli',
                  image: 'cli:latest',
                  env: [
                    {
                      name: 'CLASSIFYRE_OUTPUT_REST_URL',
                      value: 'http://api.svc:8000',
                    },
                  ],
                },
              ],
            },
          },
        },
      },
      {
        sourceId: 'detector-1-scenario-1',
        mode: 'evaluation',
        evaluationInputUrl:
          'http://api.svc:8000/custom-detectors/detector-1/test-scenarios/scenario-1/input',
        evaluationFileExt: '.txt',
        evaluationDetectorsB64: Buffer.from(
          JSON.stringify(detectors),
          'utf8',
        ).toString('base64'),
      },
    );
    const podSpec = job.spec?.template?.spec;
    const env = podSpec?.containers?.[0]?.env ?? [];

    // File is NOT inlined anymore.
    expect(
      env.find((item: any) => item.name === 'EVALUATION_FILE_B64'),
    ).toBeUndefined();
    expect(
      env.find((item: any) => item.name === 'EVALUATION_FILE_EXT')?.value,
    ).toBe('.txt');
    expect(
      env.find((item: any) => item.name === 'EVALUATION_DETECTORS_B64')?.value,
    ).toBe(Buffer.from(JSON.stringify(detectors), 'utf8').toString('base64'));

    // emptyDir volume mounted into the main container.
    expect(
      podSpec.volumes?.find((v: any) => v.name === 'evaluation-input')
        ?.emptyDir,
    ).toBeDefined();
    expect(
      podSpec.containers[0].volumeMounts?.find(
        (m: any) => m.name === 'evaluation-input',
      )?.mountPath,
    ).toBe('/evaluation-input');

    // init-container fetches the file from the API into the volume.
    const init = podSpec.initContainers?.find(
      (c: any) => c.name === 'evaluation-input-fetch',
    );
    expect(init).toBeDefined();
    expect(init.image).toBe('cli:latest');
    expect(
      init.volumeMounts?.find((m: any) => m.name === 'evaluation-input')
        ?.mountPath,
    ).toBe('/evaluation-input');
    expect(init.args?.[0]).toContain('EVALUATION_INPUT_URL');
    expect(
      init.env?.find((e: any) => e.name === 'EVALUATION_INPUT_URL')?.value,
    ).toContain('/custom-detectors/detector-1/test-scenarios/scenario-1/input');
  });

  it('gives the key to the notebook file download, not to the notebook', async () => {
    const previous = process.env.CLASSIFYRE_INTERNAL_KEY;
    process.env.CLASSIFYRE_INTERNAL_KEY = 'job-key';
    try {
      const service = new KubernetesCliJobService(
        mockInstanceSettings(),
        new InternalApiKeyService(),
      );
      const job = await (service as any).buildJobFromTemplate(
        {
          apiVersion: 'batch/v1',
          kind: 'Job',
          spec: {
            template: {
              spec: { containers: [{ name: 'cli', image: 'cli:latest' }] },
            },
          },
        },
        { sourceId: 'source-1', mode: 'notebook', notebookFilesB64: 'W10=' },
      );
      const podSpec = job.spec.template.spec;
      const keyOf = (c: any) =>
        c.env?.find((e: any) => e.name === 'CLASSIFYRE_INTERNAL_KEY')?.value;

      const [init] = podSpec.initContainers;
      expect(init.name).toBe('notebook-files-fetch');
      expect(keyOf(init)).toBe('job-key');
      expect(init.args[0]).toContain('opener.open(request(src,True)');
      expect(init.args[0]).toContain('add_unredirected_header');
      expect(keyOf(podSpec.containers[0])).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.CLASSIFYRE_INTERNAL_KEY;
      else process.env.CLASSIFYRE_INTERNAL_KEY = previous;
    }
  });

  it('transports a positive/counterexample batch into one evaluation job', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const inputs = [
      { url: 'data:text/plain;base64,cG9zaXRpdmU=', fileExtension: '.txt' },
      { url: 'https://cdn.example.test/counter.png', fileExtension: '.png' },
    ];
    const encoded = Buffer.from(JSON.stringify(inputs), 'utf8').toString(
      'base64',
    );
    const job = await (service as any).buildJobFromTemplate(
      {
        apiVersion: 'batch/v1',
        kind: 'Job',
        spec: {
          template: {
            spec: {
              containers: [{ name: 'cli', image: 'cli:latest' }],
            },
          },
        },
      },
      {
        sourceId: 'batch-test',
        mode: 'evaluation',
        evaluationInputsB64: encoded,
        evaluationDetectorsB64: 'W10=',
      },
    );

    const podSpec = job.spec.template.spec;
    const mainEnv = podSpec.containers[0].env;
    expect(
      mainEnv.find((item: any) => item.name === 'EVALUATION_INPUTS_B64')?.value,
    ).toBe(encoded);
    const init = podSpec.initContainers[0];
    expect(
      init.env.find((item: any) => item.name === 'EVALUATION_INPUTS_B64')
        ?.value,
    ).toBe(encoded);
    expect(init.args[0]).toContain('input-{index:03d}');
    expect(init.args[0]).toContain('SafeRedirect');
    expect(podSpec.containers[0].args[0]).toContain(
      'EVALUATION_PATH=/evaluation-input',
    );
  });

  it('materializes every batched data URL with its original extension', () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const directory = mkdtempSync(join(tmpdir(), 'evaluation-input-'));
    const inputs = [
      { url: 'data:text/plain;base64,cG9zaXRpdmU=', fileExtension: '.txt' },
      {
        url: 'data:application/octet-stream;base64,AAEC',
        fileExtension: '.bin',
      },
    ];
    try {
      execFileSync(
        '/bin/sh',
        ['-lc', (service as any).buildEvaluationFetchCommand(directory)],
        {
          env: {
            ...process.env,
            EVALUATION_INPUTS_B64: Buffer.from(
              JSON.stringify(inputs),
              'utf8',
            ).toString('base64'),
          },
        },
      );
      expect(readFileSync(join(directory, 'input-000.txt'), 'utf8')).toBe(
        'positive',
      );
      expect(readFileSync(join(directory, 'input-001.bin'))).toEqual(
        Buffer.from([0, 1, 2]),
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it.each([
    ['SNOWFLAKE_MAX_ESTIMATED_BYTES', '10737418240'],
    ['SNOWFLAKE_MAX_ESTIMATED_BYTES', undefined],
    ['BIGQUERY_MAX_BYTES_BILLED', '5368709120'],
    ['BIGQUERY_MAX_BYTES_BILLED', undefined],
  ])(
    'gives a query Job the same %s as the worker (%s)',
    async (limit, configured) => {
      const name = `CLASSIFYRE_QUERY_${limit}`;
      const before = process.env[name];
      if (configured === undefined) delete process.env[name];
      else process.env[name] = configured;
      try {
        const service = new KubernetesCliJobService(
          mockInstanceSettings(),
          new InternalApiKeyService(),
        );
        const job = await (service as any).buildJobFromTemplate(
          {
            apiVersion: 'batch/v1',
            kind: 'Job',
            spec: {
              template: {
                spec: { containers: [{ name: 'cli', image: 'cli:latest' }] },
              },
            },
          },
          { sourceId: 'query-run', mode: 'query' },
        );
        const env = job.spec.template.spec.containers[0].env;
        expect(
          env.find((item: any) => item.name === `CLASSIFYRE_QUERY_${limit}`)
            ?.value,
        ).toBe(configured);
      } finally {
        if (before === undefined) delete process.env[name];
        else process.env[name] = before;
      }
    },
  );

  it.each([
    ['query', 'K8S_CLI_QUERY_JOB'],
    ['workflow', 'K8S_CLI_WORKFLOW_JOB'],
  ])('limits the disk a %s Job may fill', async (mode, prefix) => {
    const names = [`${prefix}_DISK_REQUEST`, `${prefix}_DISK`];
    const before = names.map((name) => process.env[name]);
    const build = async () => {
      const service = new KubernetesCliJobService(
        mockInstanceSettings(),
        new InternalApiKeyService(),
      );
      const job = await (service as any).buildJobFromTemplate(
        {
          apiVersion: 'batch/v1',
          kind: 'Job',
          spec: {
            template: {
              spec: { containers: [{ name: 'cli', image: 'cli:latest' }] },
            },
          },
        },
        { sourceId: 'some-run', mode },
      );
      const { requests, limits } =
        job.spec.template.spec.containers[0].resources;
      return [requests['ephemeral-storage'], limits['ephemeral-storage']];
    };
    try {
      [process.env[names[0]], process.env[names[1]]] = ['1Gi', '20Gi'];
      expect(await build()).toEqual(['1Gi', '20Gi']);
      // Kubernetes would take the limit as the request.
      delete process.env[names[0]];
      expect(await build()).toEqual([undefined, undefined]);
    } finally {
      names.forEach((name, i) => {
        if (before[i] === undefined) delete process.env[name];
        else process.env[name] = before[i];
      });
    }
  });

  it('strips server-generated identity fields from a captured-job template', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    // Simulates K8S_CLI_JOB_TEMPLATE_PATH pointing at a dumped live Job, which
    // carries a prior job's selector + controller-uid/job-name pod labels.
    const job = await (service as any).buildJobFromTemplate(
      {
        apiVersion: 'batch/v1',
        kind: 'Job',
        metadata: {
          uid: 'old-uid',
          resourceVersion: '12345',
          labels: { 'controller-uid': 'stale-uid' },
        },
        status: { active: 1 },
        spec: {
          selector: {
            matchLabels: { 'batch.kubernetes.io/controller-uid': 'stale-uid' },
          },
          manualSelector: false,
          template: {
            metadata: {
              labels: {
                'controller-uid': 'stale-uid',
                'job-name': 'old-job',
                'batch.kubernetes.io/controller-uid': 'stale-uid',
                'batch.kubernetes.io/job-name': 'old-job',
              },
            },
            spec: { containers: [{ name: 'cli', image: 'cli:latest' }] },
          },
        },
      },
      { sourceId: 'source-1', mode: 'extract', recipe: { type: 'POSTGRESQL' } },
    );

    expect(job.status).toBeUndefined();
    expect(job.metadata?.uid).toBeUndefined();
    expect(job.metadata?.resourceVersion).toBeUndefined();
    expect(job.spec?.selector).toBeUndefined();
    expect(job.spec?.manualSelector).toBeUndefined();

    const podLabels = job.spec?.template?.metadata?.labels ?? {};
    for (const key of [
      'controller-uid',
      'job-name',
      'batch.kubernetes.io/controller-uid',
      'batch.kubernetes.io/job-name',
    ]) {
      expect(podLabels[key]).toBeUndefined();
    }
    expect(job.metadata?.labels?.['controller-uid']).toBeUndefined();
    // Our own labels survive.
    expect(podLabels['app.kubernetes.io/managed-by']).toBe('classifyre-api');
  });

  it('injects successful-run state env var into extract jobs', async () => {
    const service = new KubernetesCliJobService(
      mockInstanceSettings(),
      new InternalApiKeyService(),
    );
    const job = await (service as any).buildJobFromTemplate(
      {
        apiVersion: 'batch/v1',
        kind: 'Job',
        spec: {
          template: {
            spec: {
              containers: [{ name: 'cli', image: 'cli:latest' }],
            },
          },
        },
      },
      {
        sourceId: 'source-1',
        runnerId: 'runner-1',
        mode: 'extract',
        recipe: { type: 'POSTGRESQL' },
        hasSuccessfulRuns: false,
      },
    );
    const env = job.spec?.template?.spec?.containers?.[0]?.env ?? [];
    const entry = env.find(
      (item) => item.name === 'CLASSIFYRE_SOURCE_HAS_SUCCESSFUL_RUN',
    );

    expect(entry?.value).toBe('0');
  });
});
