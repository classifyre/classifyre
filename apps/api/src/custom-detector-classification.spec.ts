import { ForbiddenException } from '@nestjs/common';
import { CustomDetectorsService } from './custom-detectors.service';

/**
 * A detector's column level masks columns (DQ §5.8), so lowering it, or
 * deleting the detector, shows them: only someone with `data.unmask` on the
 * workspace may. Anyone who manages detectors may raise it.
 */
describe('custom detector column classification', () => {
  const regex = { type: 'REGEX', patterns: { code: { pattern: 'BCA-\\d+' } } };

  function setup(
    level: string | null,
    capabilities: string[] = ['detector.manage'],
    wired = true,
  ) {
    const row = {
      id: 'd-1',
      key: 'cust_code',
      name: 'Code',
      description: null,
      pipelineSchema: regex,
      columnClassification: level,
      isActive: true,
      version: 1,
      trainingRuns: [],
    };
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(0),
      customDetector: {
        findUnique: jest.fn().mockResolvedValue(row),
        create: jest.fn(({ data }: { data: object }) =>
          Promise.resolve({ ...row, ...data }),
        ),
        update: jest.fn(({ data }: { data: object }) =>
          Promise.resolve({ ...row, ...data }),
        ),
        delete: jest.fn().mockResolvedValue({}),
      },
    };
    const policy = {
      capabilities: jest.fn().mockResolvedValue(new Set(capabilities)),
    };
    const actors = { current: jest.fn().mockReturnValue({ ref: 'user:a' }) };
    const service = new CustomDetectorsService(
      prisma as never,
      {} as never,
      undefined,
      wired ? (policy as never) : undefined,
      wired ? (actors as never) : undefined,
    );
    return { service, prisma };
  }

  it('is off unless set, and returned when set', async () => {
    const { service } = setup(null);
    const plain = await service.create({ name: 'Code', pipelineSchema: regex });
    expect(plain.columnClassification).toBeNull();
    const set = await service.create({
      name: 'Code',
      pipelineSchema: regex,
      columnClassification: 'sensitive',
    });
    expect(set.columnClassification).toBe('sensitive');
  });

  it('refuses a level on a detector that never names a column', async () => {
    const { service } = setup(null);
    await expect(
      service.create({
        name: 'Hold',
        pipelineSchema: { type: 'TAG', label: 'Hold' },
        columnClassification: 'secret',
      }),
    ).rejects.toThrow(/column/i);
  });

  it('lets a detector manager raise the level, and edit without touching it', async () => {
    const { service, prisma } = setup('personal');
    await service.update('d-1', { columnClassification: 'secret' });
    await service.update('d-1', { name: 'Renamed' });
    expect(prisma.customDetector.update).toHaveBeenCalledTimes(2);
    expect(prisma.customDetector.update.mock.calls[1][0].data).toMatchObject({
      columnClassification: 'personal',
    });
  });

  it.each([
    [
      'lowering',
      (s: CustomDetectorsService) =>
        s.update('d-1', { columnClassification: 'confidential' }),
    ],
    [
      'clearing',
      (s: CustomDetectorsService) =>
        s.update('d-1', { columnClassification: null }),
    ],
    ['deleting', (s: CustomDetectorsService) => s.delete('d-1')],
  ])('%s needs data.unmask on the workspace', async (_name, change) => {
    const refused = setup('sensitive');
    await expect(change(refused.service)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(refused.prisma.customDetector.update).not.toHaveBeenCalled();
    expect(refused.prisma.customDetector.delete).not.toHaveBeenCalled();
    expect(refused.prisma.$executeRaw).not.toHaveBeenCalled();

    const allowed = setup('sensitive', ['detector.manage', 'data.unmask']);
    await expect(change(allowed.service)).resolves.toBeDefined();
  });

  it('refuses when it cannot tell who is asking', async () => {
    const { service } = setup('sensitive', ['data.unmask'], false);
    await expect(service.delete('d-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('deletes a detector without a level as before', async () => {
    const { service } = setup(null);
    await expect(service.delete('d-1')).resolves.toEqual({ deleted: true });
  });
});
