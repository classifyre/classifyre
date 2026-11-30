import { IamBootstrapService } from './iam-bootstrap.service';
import type { IdentityService } from './identity.service';

describe('IamBootstrapService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stays not ready until identity.bootstrap() succeeds after retries', async () => {
    const bootstrap = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('identity server starting'))
      .mockResolvedValueOnce(undefined);
    const service = new IamBootstrapService({
      bootstrap,
      recordDirectoryLinks: () => Promise.resolve(),
    } as unknown as IdentityService);

    expect(service.isReady()).toBe(false);

    service.onApplicationBootstrap();
    await Promise.resolve();
    await Promise.resolve();
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(service.isReady()).toBe(false);

    await jest.advanceTimersByTimeAsync(5_000);
    expect(bootstrap).toHaveBeenCalledTimes(2);
    expect(service.isReady()).toBe(true);

    service.onApplicationShutdown();
  });

  it('cancels pending retries on application shutdown', async () => {
    const bootstrap = jest
      .fn<Promise<void>, []>()
      .mockRejectedValue(new Error('still booting'));
    const service = new IamBootstrapService({
      bootstrap,
      recordDirectoryLinks: () => Promise.resolve(),
    } as unknown as IdentityService);

    service.onApplicationBootstrap();
    await Promise.resolve();
    await Promise.resolve();
    expect(bootstrap).toHaveBeenCalledTimes(1);

    service.onApplicationShutdown();
    await jest.advanceTimersByTimeAsync(15_000);
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(service.isReady()).toBe(false);
  });

  it('is ready while directory links still wait for the realm setup', async () => {
    const recordDirectoryLinks = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('may not list providers yet'))
      .mockResolvedValue(undefined);
    const service = new IamBootstrapService({
      bootstrap: () => Promise.resolve(),
      recordDirectoryLinks,
    } as unknown as IdentityService);

    service.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(0);
    expect(service.isReady()).toBe(true);
    expect(recordDirectoryLinks).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(5_000);
    expect(recordDirectoryLinks).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(recordDirectoryLinks).toHaveBeenCalledTimes(2);
    service.onApplicationShutdown();
  });
});
