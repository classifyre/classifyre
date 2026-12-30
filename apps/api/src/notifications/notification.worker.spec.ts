import { NotificationWorker } from './notification.worker';

function setup(findMany: jest.Mock) {
  const fanOut = jest.fn().mockResolvedValue(undefined);
  const worker = new NotificationWorker(
    { notification: { findMany } } as never,
    {} as never,
    {
      getBossAsync: () =>
        Promise.resolve({ schedule: jest.fn().mockResolvedValue(undefined) }),
      work: jest.fn().mockResolvedValue(undefined),
    } as never,
    {
      createQueues: jest.fn().mockResolvedValue(undefined),
      fanOut,
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { worker, fanOut };
}

describe('NotificationWorker', () => {
  it('hands out at once what was made before its queues were there', async () => {
    const { worker, fanOut } = setup(
      jest.fn().mockResolvedValue([{ id: 'first-scan' }]),
    );
    await worker.registerForNamespace();
    expect(fanOut).toHaveBeenCalledWith('first-scan');
  });

  it('starts also when it cannot look', async () => {
    const { worker, fanOut } = setup(
      jest.fn().mockRejectedValue(new Error('no connection')),
    );
    await expect(worker.registerForNamespace()).resolves.toBeUndefined();
    expect(fanOut).not.toHaveBeenCalled();
  });
});
