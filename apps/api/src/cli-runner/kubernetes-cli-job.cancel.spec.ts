import { KubernetesCliJobService } from './kubernetes-cli-job.service';

describe('KubernetesCliJobService cancellation', () => {
  function createService() {
    const deleteNamespacedJob = jest.fn().mockResolvedValue({});
    const service = new KubernetesCliJobService(
      undefined as never,
      undefined as never,
    );
    (service as unknown as Record<string, unknown>).namespace = 'classifyre';
    (service as unknown as Record<string, unknown>).batchApi = {
      deleteNamespacedJob,
    };
    jest
      .spyOn(
        service as unknown as { ensureKubernetesClients: () => Promise<void> },
        'ensureKubernetesClients',
      )
      .mockResolvedValue(undefined);
    return { service, deleteNamespacedJob };
  }

  it('cancels a tracked notebook job and clears tracking map', async () => {
    const { service, deleteNamespacedJob } = createService();
    const tracked = (
      service as unknown as {
        runningJobsByRunnerId: Map<
          string,
          { jobName: string; namespace: string }
        >;
      }
    ).runningJobsByRunnerId;
    tracked.set('exec-1', { jobName: 'cli-nb-1', namespace: 'classifyre' });

    const cancelled = await service.cancelNotebookJob('exec-1');
    expect(cancelled).toBe(true);
    expect(deleteNamespacedJob).toHaveBeenCalledWith({
      name: 'cli-nb-1',
      namespace: 'classifyre',
      propagationPolicy: 'Background',
    });
    expect(tracked.has('exec-1')).toBe(false);
  });

  it('cancels a notebook job cross-pod via persistedRef when not tracked locally', async () => {
    const { service, deleteNamespacedJob } = createService();
    const cancelled = await service.cancelNotebookJob('exec-remote', {
      jobName: 'cli-nb-remote',
      namespace: 'other-ns',
    });
    expect(cancelled).toBe(true);
    expect(deleteNamespacedJob).toHaveBeenCalledWith({
      name: 'cli-nb-remote',
      namespace: 'other-ns',
      propagationPolicy: 'Background',
    });
  });

  it('returns false when cancelling an unknown query or notebook job', async () => {
    const { service, deleteNamespacedJob } = createService();
    expect(await service.cancelQueryJob('unknown-run')).toBe(false);
    expect(await service.cancelNotebookJob('unknown-exec')).toBe(false);
    expect(deleteNamespacedJob).not.toHaveBeenCalled();
  });
});
