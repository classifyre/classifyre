import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AssistantWorkflowAction } from '@workspace/schemas/assistant';
import {
  sdkReference,
  staticProblems,
  WorkflowChatService,
  type ChatPage,
} from './workflow-chat.service';
import { workflowDefinition } from './workflow-rules';

const code = (source: string, id = 'main') => ({ id, type: 'code', source });

describe('staticProblems', () => {
  const none = { variables: [], secrets: [] };
  const definition = (source: string) =>
    workflowDefinition({
      cells: [code(source)],
      inputs: [{ name: 'orders', assetId: 'a1' }],
      outputs: [{ name: 'totals' }],
      packages: [],
      variables: {},
    });

  it('accepts code that keeps to the SDK and the declared names', () => {
    expect(
      staticProblems(
        definition(
          'from classifyre import ctx\nt = ctx.sql("SELECT * FROM orders")\nctx.write("totals", ctx.read("orders"))',
        ),
        none,
      ),
    ).toEqual([]);
  });

  it('names what does not exist, and what does', () => {
    const problems = staticProblems(
      definition(
        'ctx.load("orders")\nctx.read("order")\nctx.write("sums", t)\nctx.secret("TOKEN")',
      ),
      none,
    ).join('\n');
    expect(problems).toContain('ctx.load does not exist');
    expect(problems).toContain('Inputs: orders');
    expect(problems).toContain('Outputs: totals');
    expect(problems).toContain('there is no such secret');
  });

  it('takes Spark code only where the workflow runs on Spark', () => {
    const code = definition('ctx.write("totals", ctx.spark_read("orders"))');
    expect(staticProblems(code, none)).toEqual([
      expect.stringContaining('need a Spark source'),
    ]);
    expect(
      staticProblems({ ...code, engineSourceId: 'spark-1' }, none),
    ).toEqual([]);
    expect(
      staticProblems(
        { ...definition('ctx.spark_read("order")'), engineSourceId: 's' },
        none,
      ),
    ).toEqual([expect.stringContaining('Inputs: orders')]);
  });

  it('accepts a setting that brings its own default', () => {
    expect(
      staticProblems(
        definition(
          'ctx.var("REGION", "EU")\nctx.var(\n  "LIMIT",\n  10,\n)\nctx.secret("TOKEN", None)',
        ),
        none,
      ),
    ).toEqual([]);
    expect(staticProblems(definition('ctx.var("REGION", )'), none)).toEqual([
      expect.stringContaining('REGION'),
    ]);
  });

  it('leaves comments alone', () => {
    expect(staticProblems(definition('# ctx.nope("x")'), none)).toEqual([]);
  });
});

describe('sdkReference', () => {
  it('describes what the runtime offers', () => {
    expect(sdkReference()).toContain('### ctx.read');
    expect(sdkReference()).toContain('### ctx.write');
  });
});

describe('WorkflowChatService', () => {
  const workflow = {
    id: 'w1',
    ownerSub: 'ada',
    variables: {} as Record<string, string>,
    secrets: {},
  };
  const page: ChatPage = {
    workflowId: 'w1',
    cells: [code('print(1)', 'one')],
    inputs: [],
    outputs: [],
    packages: [],
    mayUseSecrets: false,
  };
  const proposal: AssistantWorkflowAction = {
    type: 'set_workflow',
    cells: [
      { id: 'one' },
      { type: 'code', source: 'ctx.write("totals", ctx.read("orders"))' },
    ],
    inputs: [{ name: 'orders', table: 'shop.public.orders' }],
    outputs: [{ name: 'totals' }],
  };
  let runs: { start: jest.Mock; cancel: jest.Mock };
  let ended: Record<string, unknown>;
  let service: WorkflowChatService;
  let caller: string;
  let tested: number;

  const check = (
    action = proposal,
    over: Partial<ChatPage> = {},
    signal = new AbortController().signal,
  ) =>
    service.check({ ...page, ...over }, action, {
      signal,
      onTest: (work) => {
        tested += 1;
        return work();
      },
    });

  beforeEach(() => {
    caller = 'ada';
    tested = 0;
    workflow.variables = {};
    ended = {
      id: 'r1',
      status: 'SUCCESS',
      error: null,
      result: {
        result: {
          outputs: [
            {
              name: 'totals',
              rowCount: 3,
              columns: [{ name: 'id', type: 'int64' }],
            },
          ],
        },
        cells: [{ outputs: [{ text: 'a private row' }] }],
      },
    };
    runs = {
      start: jest.fn().mockResolvedValue({ id: 'r1' }),
      cancel: jest.fn().mockResolvedValue(undefined),
    };
    const table = (sqlName: string, assetId: string, canQuery: boolean) => ({
      sqlName,
      assetId,
      canQuery,
    });
    service = new WorkflowChatService(
      {
        workflow: { findUnique: jest.fn(() => Promise.resolve(workflow)) },
        workflowRun: { findUnique: jest.fn(() => Promise.resolve(ended)) },
      } as never,
      { callerSub: () => caller } as never,
      runs as never,
      {
        requestPrincipal: jest.fn().mockResolvedValue({}),
        catalog: jest.fn().mockResolvedValue({
          sources: [
            {
              tables: [
                table('shop.public.orders', 'a1', true),
                table('hr.public.salaries', 'a2', false),
              ],
            },
          ],
        }),
      } as never,
    );
  });

  it('puts real tables and unchanged cells in, and reports the test without rows', async () => {
    const result = await check();
    expect(result.problems).toEqual([]);
    expect(result.action).toMatchObject({
      inputs: [{ name: 'orders', assetId: 'a1' }],
      cells: [{ id: 'one', source: 'print(1)' }, { type: 'code' }],
      check: {
        status: 'passed',
        outputs: [
          {
            name: 'totals',
            rowCount: 3,
            columns: [{ name: 'id', type: 'int64' }],
          },
        ],
      },
    });
    expect(JSON.stringify(result)).not.toContain('private row');
    expect(runs.start).toHaveBeenCalledWith(
      workflow,
      expect.objectContaining({ kind: 'TEST', triggeredBy: 'user:ada' }),
    );
  });

  it('runs nothing for a table that does not exist or may not be queried', async () => {
    const unknown = await check({
      ...proposal,
      inputs: [{ name: 'orders', table: 'shop.orders' }],
    });
    expect(unknown.problems[0]).toContain('shop.public.orders');
    expect(unknown.action).toBeUndefined();
    const closed = await check({
      ...proposal,
      inputs: [{ name: 'orders', table: 'hr.public.salaries' }],
    });
    expect(closed.problems[0]).toContain('may not query');
    expect(runs.start).not.toHaveBeenCalled();
  });

  it('checks against the Spark source chosen on the page, saved or not', async () => {
    const onSpark = {
      ...proposal,
      cells: [{ id: 'one', type: 'code', source: 'ctx.spark.range(3)' }],
    } as typeof proposal;
    const here = await check(onSpark);
    expect(here.problems[0]).toContain('need a Spark source');
    expect(runs.start).not.toHaveBeenCalled();
    const there = await check(onSpark, { engineSourceId: 'spark-1' });
    expect(there.problems).toEqual([]);
    expect(runs.start.mock.calls[0][1]).toMatchObject({
      draft: { engineSourceId: 'spark-1' },
    });
  });

  it('gives the error of the code back, with its place', async () => {
    ended = {
      status: 'ERROR',
      error: { code: 'KeyError', message: "'city'", cellId: 'one', line: 2 },
    };
    expect((await check()).problems).toEqual([
      'In cell "one", line 2: KeyError: \'city\'',
    ]);
  });

  it('does not blame the code when the run was refused or another is going on', async () => {
    ended = {
      status: 'ERROR',
      error: { code: 'refused', message: 'No longer allowed.' },
    };
    expect((await check()).action?.check).toEqual({
      status: 'skipped',
      note: 'No longer allowed.',
    });
    runs.start.mockRejectedValue(new ConflictException());
    expect((await check()).action?.check?.status).toBe('skipped');
    runs.start.mockRejectedValue(new BadRequestException('Too long.'));
    expect((await check()).problems).toEqual(['Too long.']);
  });

  it('runs code that holds variables or secrets only when allowed', async () => {
    workflow.variables = { REGION: 'EU' };
    expect((await check()).action?.check?.status).toBe('skipped');
    expect(tested).toBe(0);
    expect(
      (await check(proposal, { mayUseSecrets: true })).action?.check?.status,
    ).toBe('passed');
  });

  it('stops the test when the person stops the chat', async () => {
    ended = { status: 'RUNNING' };
    const stop = new AbortController();
    stop.abort();
    await check(proposal, {}, stop.signal);
    expect(runs.cancel).toHaveBeenCalled();
  });

  it('works for the owner only', async () => {
    caller = 'eve';
    expect((await check()).problems[0]).toContain('Only the owner');
    expect(runs.start).not.toHaveBeenCalled();
  });
});
