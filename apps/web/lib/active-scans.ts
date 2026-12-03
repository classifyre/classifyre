import { api, ResponseError } from "@workspace/api-client";

/**
 * The scans of a source that are queued or running. The API runs one scan per
 * source at a time and refuses a second with 409, so anything that is about to
 * start a scan asks first.
 */
export async function findActiveScanIds(sourceId: string): Promise<string[]> {
  const [running, queued] = await Promise.all([
    api.runners.cliRunnerControllerListRunners({
      sourceId,
      status: "RUNNING",
      take: 20,
    }),
    api.runners.cliRunnerControllerListRunners({
      sourceId,
      status: "PENDING",
      take: 20,
    }),
  ]);
  return [...running.runners, ...queued.runners].map((runner) => runner.id);
}

/** Stops each of the scans; one that finished in the meantime is not an error. */
export async function stopScans(runnerIds: readonly string[]): Promise<void> {
  await Promise.allSettled(
    runnerIds.map((runnerId) =>
      api.runners.cliRunnerControllerStopRunner({ runnerId }),
    ),
  );
}

/** The API refused to start a scan because the source already has one. */
export function isScanAlreadyRunning(error: unknown): boolean {
  return error instanceof ResponseError && error.response.status === 409;
}
