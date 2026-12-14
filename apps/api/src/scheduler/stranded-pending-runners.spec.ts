import { RunnerStatus } from '@prisma/client';
import { RunnerCleanupService } from './runner-cleanup.service';

/**
 * A queued run starts when another run ends. One that was queued although
 * nothing was running has no such event to wait for: seen on 2026-12-14, when
 * the count of running scans failed ("too many clients already"), the new run
 * was held as PENDING, and it stayed there with every slot free.
 */
describe('stranded pending runners', () => {
  function harness(pending: number) {
    const prisma = {
      runner: {
        count: jest.fn().mockResolvedValue(pending),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const cliRunner = {
      promotePendingRunners: jest.fn().mockResolvedValue(undefined),
    };
    const service = new RunnerCleanupService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      cliRunner as never,
    );
    const tick = () =>
      (
        service as unknown as { handleReapJob(jobs: unknown[]): Promise<void> }
      ).handleReapJob([]);
    return { prisma, cliRunner, tick };
  }

  it('starts a waiting run on the next tick', async () => {
    const { prisma, cliRunner, tick } = harness(1);
    await tick();
    expect(prisma.runner.count).toHaveBeenCalledWith({
      where: { status: RunnerStatus.PENDING },
    });
    expect(cliRunner.promotePendingRunners).toHaveBeenCalledTimes(1);
  });

  it('leaves the queue alone when this workspace has nothing waiting', async () => {
    const { cliRunner, tick } = harness(0);
    await tick();
    expect(cliRunner.promotePendingRunners).not.toHaveBeenCalled();
  });

  it('still starts waiting runs when reaping orphans fails', async () => {
    const { prisma, cliRunner, tick } = harness(1);
    prisma.runner.findMany.mockRejectedValue(new Error('too many clients'));
    await expect(tick()).rejects.toThrow('too many clients');
    expect(cliRunner.promotePendingRunners).toHaveBeenCalledTimes(1);
  });
});
