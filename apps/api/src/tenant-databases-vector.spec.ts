import { Logger } from '@nestjs/common';
import { updateVectorExtensionIfNeeded } from './tenant-databases';

describe('updateVectorExtensionIfNeeded', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('updates pgvector when the server provides a newer version', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce({
        rows: [{ installed_version: '0.8.7', default_version: '1.0.0' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await updateVectorExtensionIfNeeded({ query }, 'classifyre_t_abc');

    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenNthCalledWith(2, 'ALTER EXTENSION vector UPDATE');
  });

  it('does nothing when pgvector is already at the server default version', async () => {
    const query = jest.fn().mockResolvedValueOnce({
      rows: [{ installed_version: '1.0.0', default_version: '1.0.0' }],
    });

    await updateVectorExtensionIfNeeded({ query }, 'classifyre_t_abc');

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('does nothing when pgvector is not installed in the database', async () => {
    const query = jest.fn().mockResolvedValueOnce({
      rows: [{ installed_version: null, default_version: '1.0.0' }],
    });

    await updateVectorExtensionIfNeeded({ query }, 'control database');

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('logs the exact DBA command and continues when ALTER EXTENSION is denied', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const query = jest
      .fn()
      .mockResolvedValueOnce({
        rows: [{ installed_version: '0.8.7', default_version: '1.0.0' }],
      })
      .mockRejectedValueOnce(new Error('must be owner of extension vector'));

    await expect(
      updateVectorExtensionIfNeeded({ query }, 'classifyre_t_abc'),
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('ALTER EXTENSION vector UPDATE;'),
    );
  });
});
