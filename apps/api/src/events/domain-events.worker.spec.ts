import { DomainEventsWorker } from './domain-events.worker';
import { DOMAIN_EVENTS_DISPATCH_QUEUE } from './domain-events.constants';

function setup(waiting: { id: string } | null | Error) {
  const boss = {
    createQueue: jest.fn().mockResolvedValue(undefined),
    schedule: jest.fn().mockResolvedValue(undefined),
    send: jest.fn().mockResolvedValue('job'),
  };
  const findFirst = jest.fn(() =>
    waiting instanceof Error
      ? Promise.reject(waiting)
      : Promise.resolve(waiting),
  );
  const worker = new DomainEventsWorker(
    {
      getBossAsync: () => Promise.resolve(boss),
      work: jest.fn().mockResolvedValue(undefined),
    } as never,
    { domainEvent: { findFirst } } as never,
    {} as never,
    {} as never,
  );
  return { worker, boss };
}

describe('DomainEventsWorker', () => {
  it('catches up at once on what happened before its queue was there', async () => {
    const { worker, boss } = setup({ id: 'first-scan' });
    await worker.registerForNamespace();
    expect(boss.send).toHaveBeenCalledWith(
      DOMAIN_EVENTS_DISPATCH_QUEUE,
      {},
      expect.objectContaining({ singletonKey: 'dispatch' }),
    );
  });

  it('asks for nothing when nothing waits', async () => {
    const { worker, boss } = setup(null);
    await worker.registerForNamespace();
    expect(boss.send).not.toHaveBeenCalled();
  });

  it('starts also when it cannot look', async () => {
    const { worker, boss } = setup(new Error('no connection'));
    await expect(worker.registerForNamespace()).resolves.toBeUndefined();
    expect(boss.schedule).toHaveBeenCalled();
  });
});
