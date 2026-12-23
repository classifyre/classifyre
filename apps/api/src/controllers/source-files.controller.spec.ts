import { ServiceUnavailableException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { SourceFilesController } from './source-files.controller';
import type { SourceFilesService } from '../source-files.service';

describe(SourceFilesController.name, () => {
  it('rejects uploads with 503 before reading multipart parts when storage is disabled', async () => {
    const create = jest.fn();
    const files = {
      assertUploadsWritable: jest.fn(() => {
        throw new ServiceUnavailableException(
          'File uploads require S3-compatible object storage to be configured.',
        );
      }),
      create,
    } as unknown as SourceFilesService;

    const parts = jest.fn();
    const request = { parts } as unknown as FastifyRequest;
    const controller = new SourceFilesController(files);

    await expect(controller.upload('source-1', request)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(parts).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
