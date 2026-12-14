import { withDbRetry } from './db-retry';
import { isTransientDbError } from './transient-db-error';

const fast = { baseDelayMs: 1, maxDelayMs: 1 };

describe('withDbRetry', () => {
  // A rollout that replaces Postgres and the API together: the old server
  // answers, says it is going away, refuses, then the new one starts up.
  it('waits out a database that is being replaced', async () => {
    const answers = [
      new Error('the database system is shutting down'),
      new Error('connect ECONNREFUSED 10.43.187.162:5432'),
      new Error('the database system is starting up'),
    ];
    const operation = jest.fn(() => {
      const error = answers.shift();
      return error ? Promise.reject(error) : Promise.resolve('ready');
    });

    await expect(
      withDbRetry(operation, { ...fast, attempts: 10 }),
    ).resolves.toBe('ready');
    expect(operation).toHaveBeenCalledTimes(4);
  });

  it('gives up after the last attempt with the original error', async () => {
    const refused = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    const operation = jest.fn(() => Promise.reject(refused));

    await expect(withDbRetry(operation, { ...fast, attempts: 3 })).rejects.toBe(
      refused,
    );
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('does not retry a real failure', async () => {
    const operation = jest.fn(() =>
      Promise.reject(new Error('relation "namespaces" does not exist')),
    );

    await expect(
      withDbRetry(operation, { ...fast, attempts: 10 }),
    ).rejects.toThrow('does not exist');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});

describe('isTransientDbError', () => {
  it('knows a server that is shutting down', () => {
    expect(
      isTransientDbError(new Error('the database system is shutting down')),
    ).toBe(true);
  });
});
