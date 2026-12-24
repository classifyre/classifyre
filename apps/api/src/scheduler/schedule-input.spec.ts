import { createScheduledSource } from './schedule-input';

describe('createScheduledSource', () => {
  const deps = () => ({
    createSource: () => Promise.resolve({ id: 'source-1' }),
    deleteSource: jest.fn((id: string) => Promise.resolve(id)),
    fetchSource: () => Promise.resolve({ id: 'source-1' }),
    upsertSchedule: jest.fn((id: string, cron: string, timezone: string) =>
      Promise.resolve(void [id, cron, timezone]),
    ),
  });

  it('scans a new source every night unless told otherwise', async () => {
    const it = deps();
    await createScheduledSource(it, { type: 'POSTGRESQL' });
    expect(it.upsertSchedule).toHaveBeenCalledWith(
      'source-1',
      expect.stringMatching(/^\d+ [01] \* \* \*$/),
      'UTC',
    );
  });

  it('gives a source that runs code no schedule', async () => {
    const it = deps();
    const source = await createScheduledSource(it, { type: 'SPARK_CONNECT' });
    expect(source).toEqual({ id: 'source-1' });
    expect(it.upsertSchedule).not.toHaveBeenCalled();
  });

  it('still refuses a schedule asked for on one, and leaves no source behind', async () => {
    const it = deps();
    it.upsertSchedule.mockRejectedValue(new Error('nothing to schedule'));
    await expect(
      createScheduledSource(it, {
        type: 'SPARK_CONNECT',
        scheduleEnabled: true,
        scheduleCron: '0 3 * * *',
      }),
    ).rejects.toThrow('nothing to schedule');
    expect(it.deleteSource).toHaveBeenCalledWith('source-1');
  });
});
