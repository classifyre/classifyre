import type { WorkflowDetailDto } from './workflows.dto';
import { WorkflowAgentService } from './workflow-agent.service';
import { WorkflowChatService } from './workflow-chat.service';

const detail = (over: Partial<WorkflowDetailDto> = {}) =>
  ({
    id: 'w-1',
    name: 'Totals',
    description: null,
    owner: { ref: 'user:ann', displayName: 'Ann' },
    mine: true,
    agentAccess: true,
    revision: 3,
    cells: [{ id: 'main', type: 'code', source: 'x = 1' }],
    inputs: [],
    outputs: [{ name: 'totals' }],
    packages: [],
    variables: { REGION: 'EU' },
    secretNames: ['TOKEN'],
    results: [],
    dataProducts: [],
    scheduleEnabled: false,
    lastRun: null,
    ...over,
  }) as unknown as WorkflowDetailDto;

const run = (over: Record<string, unknown> = {}) => ({
  id: 'r-1',
  workflowId: 'w-1',
  kind: 'TEST',
  status: 'SUCCESS',
  revision: 3,
  outputs: [],
  error: null,
  published: false,
  result: {
    cells: [
      {
        cellId: 'main',
        status: 'success',
        durationMs: 5,
        outputs: [
          { type: 'stream', name: 'stdout', text: 'hello' },
          { type: 'display', data: { 'image/png': 'AAAA' } },
        ],
      },
    ],
    result: {
      outputs: [
        { name: 'totals', rowCount: 2, columns: [{ name: 'n', type: 'int' }] },
      ],
    },
  },
  ...over,
});

function setup(workflow = detail()) {
  const workflows = {
    get: jest.fn(() => Promise.resolve(workflow)),
    update: jest.fn(() => Promise.resolve({ ...workflow, revision: 4 })),
    create: jest.fn(() => Promise.resolve(workflow)),
    start: jest.fn(() => Promise.resolve(run({ status: 'PENDING' }))),
    getRun: jest.fn(() => Promise.resolve(run())),
    cancel: jest.fn(() => Promise.resolve()),
    getVersion: jest.fn(() =>
      Promise.resolve({
        revision: 3,
        snapshot: { cells: [], variables: { REGION: 'EU' } },
        previous: { cells: [], variables: { REGION: 'EU' } },
      }),
    ),
    restore: jest.fn(() => Promise.resolve({ ...workflow, revision: 4 })),
  };
  const catalog = {
    requestPrincipal: () => Promise.resolve({}),
    catalog: () =>
      Promise.resolve({
        sources: [
          {
            tables: [
              {
                assetId: 't-1',
                sqlName: 'shop.main.orders',
                canQuery: true,
                columns: [
                  { name: 'id', type: 'INT' },
                  { name: 'mail', type: 'TEXT', access: 'mask', mask: 'hash' },
                ],
              },
            ],
          },
        ],
      }),
  };
  const chat = new WorkflowChatService(
    {} as never,
    {} as never,
    {} as never,
    catalog as never,
  );
  return {
    workflows,
    agent: new WorkflowAgentService(workflows as never, chat, catalog as never),
  };
}

const update = { workflowId: 'w-1', revision: 3, note: 'why' };

describe('WorkflowAgentService', () => {
  it('changes and runs nothing until the owner lets agents in', async () => {
    for (const workflow of [
      detail({ agentAccess: false }),
      detail({ mine: false }),
    ]) {
      const { agent, workflows } = setup(workflow);
      for (const attempt of [
        () => agent.update({ ...update, name: 'Sums' }),
        () => agent.start('w-1', 'TEST', {}),
        () => agent.start('w-1', 'RUN', {}),
        () => agent.cancel('w-1', 'r-1'),
        () => agent.restore('w-1', 1, 3),
      ]) {
        await expect(attempt()).rejects.toThrow(/Connect an agent|Only its/);
      }
      expect(workflows.update).not.toHaveBeenCalled();
      expect(workflows.start).not.toHaveBeenCalled();
      expect(workflows.cancel).not.toHaveBeenCalled();
      expect(workflows.restore).not.toHaveBeenCalled();
      // Reading stays: what the code printed does not come with it.
      expect(await agent.read('w-1')).toMatchObject({ youMayChangeIt: false });
      expect(await agent.run('w-1', 'r-1')).not.toHaveProperty('cells');
    }
  });

  it('lets an agent go on with what it created', async () => {
    const { agent, workflows } = setup();
    await agent.create('Totals');
    expect(workflows.create).toHaveBeenCalledWith(
      { name: 'Totals', description: undefined },
      { agentAccess: true },
    );
  });

  it('shows columns as the code gets them, and settings by name only', async () => {
    const { agent } = setup(
      detail({ inputs: [{ name: 'orders', assetId: 't-1' }] }),
    );
    const read = await agent.read('w-1');
    expect(read.inputs).toEqual([
      {
        name: 'orders',
        table: 'shop.main.orders',
        columns: ['id INT', 'mail TEXT [masked: hash]'],
      },
    ]);
    expect(read.variableNames).toEqual(['REGION']);
    expect(JSON.stringify(read)).not.toContain('"EU"');

    const version = await agent.version('w-1', 3);
    expect(version.snapshot.variableNames).toEqual(['REGION']);
    expect(JSON.stringify(version)).not.toContain('"EU"');
  });

  it('saves tables by their SQL name and keeps cells sent by id', async () => {
    const { agent, workflows } = setup();
    const saved = await agent.update({
      ...update,
      cells: [
        { id: 'main' },
        {
          source: 'ctx.write("totals", ctx.read("orders"))',
        },
      ],
      inputs: [{ name: 'orders', table: 'shop.main.orders' }],
    });
    expect(workflows.update).toHaveBeenCalledWith('w-1', {
      revision: 3,
      note: 'why',
      cells: [
        { id: 'main', type: 'code', source: 'x = 1' },
        expect.objectContaining({ type: 'code' }),
      ],
      inputs: [{ name: 'orders', assetId: 't-1' }],
    });
    expect(saved).toMatchObject({ revision: 4, saved: true });
  });

  it('saves nothing that cannot work, and says why', async () => {
    const { agent, workflows } = setup();
    await expect(
      agent.update({
        ...update,
        cells: [{ id: 'main', source: 'ctx.read("orders"); ctx.nope()' }],
      }),
    ).rejects.toThrow(/Nothing was saved[\s\S]*ctx\.nope[\s\S]*"orders"/);
    await expect(
      agent.update({ ...update, inputs: [{ name: 'a', table: 'x.orders' }] }),
    ).rejects.toThrow(/shop\.main\.orders/);
    await expect(agent.update({ ...update, revision: 2 })).rejects.toThrow(
      /at revision 3 by now/,
    );
    expect(workflows.update).not.toHaveBeenCalled();
  });

  it('restores without the variables, and names those that differ', async () => {
    const { agent, workflows } = setup(
      detail({ variables: { REGION: 'US', NEW: 'x', SAME: '1' } }),
    );
    workflows.getVersion.mockResolvedValue({
      revision: 1,
      snapshot: { cells: [], variables: { REGION: 'EU', SAME: '1' } },
      previous: null,
    } as never);
    const restored = await agent.restore('w-1', 1, 3);
    expect(workflows.restore).toHaveBeenCalledWith(
      'w-1',
      1,
      { revision: 3 },
      { keepSettings: true },
    );
    expect(restored).toMatchObject({
      revision: 4,
      variablesNotRestored: ['REGION', 'NEW'],
    });
    expect(JSON.stringify(restored)).not.toMatch(/"(EU|US)"/);

    const same = setup();
    expect(await same.agent.restore('w-1', 3, 3)).toEqual({
      workflowId: 'w-1',
      revision: 4,
      restoredFrom: 3,
    });
  });

  it('answers a test with what was written and printed', async () => {
    const { agent } = setup();
    expect(await agent.start('w-1', 'TEST', {})).toMatchObject({
      status: 'SUCCESS',
      cells: [{ cellId: 'main', printed: 'hello\n[image/png]' }],
      written: [{ name: 'totals', rowCount: 2 }],
    });
  });

  it('says how to wait on when it takes longer', async () => {
    const { agent, workflows } = setup();
    workflows.getRun.mockResolvedValue(run({ status: 'RUNNING' }));
    const going = await agent.start('w-1', 'TEST', { waitSeconds: 0 });
    expect(going).toHaveProperty(
      'next',
      expect.stringContaining('get_workflow_run'),
    );
  });

  it('refuses a run of another workflow', async () => {
    const { agent, workflows } = setup();
    workflows.getRun.mockResolvedValue(run({ workflowId: 'w-2' }));
    await expect(agent.run('w-1', 'r-1')).rejects.toThrow('another workflow');
  });
});
