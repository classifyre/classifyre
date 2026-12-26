import { BadRequestException } from '@nestjs/common';
import { GlossaryController } from './glossary.controller';

describe('GlossaryController', () => {
  it('refuses a base address given twice', async () => {
    // As Fastify hands over `?baseUrl=a&baseUrl=b`.
    const twice = ['https://a.test', 'https://b.test'] as unknown as string;
    await expect(
      GlossaryController.prototype.export.call(
        {} as GlossaryController,
        {} as never,
        'skos',
        undefined,
        undefined,
        twice,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
