import { BadRequestException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { SourceFilesController } from './source-files.controller';
import type { SourceFilesService } from '../source-files.service';

describe(SourceFilesController.name, () => {
  it('refuses an upload before reading it when no storage was chosen', async () => {
    const create = jest.fn();
    const files = {
      assertUploadsWritable: jest
        .fn()
        .mockRejectedValue(new BadRequestException('Choose an S3 source')),
      create,
    } as unknown as SourceFilesService;

    const parts = jest.fn();
    const request = { parts } as unknown as FastifyRequest;
    const controller = new SourceFilesController(files);

    await expect(controller.upload('source-1', request)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(parts).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
