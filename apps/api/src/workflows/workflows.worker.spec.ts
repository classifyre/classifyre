import { WORKFLOWS_TICK_QUEUE, WorkflowsWorker } from './workflows.worker';

function setup(hasWorkflow: boolean) {
  const boss = {
    createQueue: jest.fn().mockResolvedValue(undefined),
    schedule: jest.fn().mockResolvedValue(undefined),
    unschedule: jest.fn().mockResolvedValue(undefined),
  };
  const work = jest.fn().mockResolvedValue(undefined);
  const tick = jest.fn().mockResolvedValue(undefined);
  const worker = new WorkflowsWorker(
    { getBossAsync: () => Promise.resolve(boss), work } as never,
    { tick } as never,
    {
      workflow: {
        findFirst: () => Promise.resolve(hasWorkflow ? { id: 'w' } : null),
      },
    } as never,
  );
  return { boss, work, tick, worker };
}

describe('WorkflowsWorker', () => {
  it('ticks every minute where there is a workflow', async () => {
    const { boss, work, worker } = setup(true);
    await worker.registerForNamespace();
    expect(work).toHaveBeenCalledWith(
      WORKFLOWS_TICK_QUEUE,
      { localConcurrency: 1 },
      expect.any(Function),
    );
    expect(boss.schedule).toHaveBeenCalledWith(
      WORKFLOWS_TICK_QUEUE,
      '* * * * *',
      {},
      { tz: 'UTC' },
    );
  });

  it('does not tick in a workspace without one, until the first is made', async () => {
    const { boss, worker } = setup(false);
    await worker.registerForNamespace();
    expect(boss.schedule).not.toHaveBeenCalled();
    expect(boss.unschedule).toHaveBeenCalledWith(WORKFLOWS_TICK_QUEUE);
    await worker.startTicking();
    expect(boss.schedule).toHaveBeenCalledTimes(1);
  });

  it('goes on after a tick that failed', async () => {
    const { work, tick, worker } = setup(true);
    await worker.registerForNamespace();
    const handler = work.mock.calls[0][2] as () => Promise<void>;
    tick.mockRejectedValueOnce(new Error('no connection'));
    await expect(handler()).resolves.toBeUndefined();
    await handler();
    expect(tick).toHaveBeenCalledTimes(2);
  });
});
