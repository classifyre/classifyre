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
    over: Record<string, unknown> = {},
  ) {
    const row = {
      id: 'd-1',
      key: 'cust_code',
      name: 'Code',
      description: null,
      pipelineSchema: regex,
      columnClassification: level,
      classifiedColumns: [] as string[],
      isActive: true,
      version: 1,
      trainingRuns: [],
      ...over,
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

  it.each([
    ['TAG', { label: 'Hold' }],
    ['TEXT_CLASSIFICATION', { model: 'acme/classifier' }],
  ])('%s detectors can have a level and columns too', async (type, schema) => {
    const { service } = setup(null);
    const made = await service.create({
      name: 'Hold',
      pipelineSchema: { type, ...schema },
      columnClassification: 'secret',
      classifiedColumns: [' Notes ', 'notes', 'Salary', ''],
    });
    expect(made.columnClassification).toBe('secret');
    // Trimmed, and once each whatever their case.
    expect(made.classifiedColumns).toEqual(['Notes', 'Salary']);
  });

  it('refuses a level on an image detector: pictures have no columns', async () => {
    const { service } = setup(null);
    await expect(
      service.create({
        name: 'Passport photos',
        pipelineSchema: { type: 'IMAGE_CLASSIFICATION' },
        columnClassification: 'secret',
      }),
    ).rejects.toThrow(/image/i);
  });

  it('refuses columns on a detector that finds its own', async () => {
    const { service } = setup(null);
    await expect(
      service.create({
        name: 'Code',
        pipelineSchema: regex,
        columnClassification: 'secret',
        classifiedColumns: ['notes'],
      }),
    ).rejects.toThrow(/regex/i);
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

  describe('on a detector that judges whole tables', () => {
    const tag = { type: 'TAG', label: 'Hold' };
    const on = (
      classifiedColumns: string[],
      capabilities = ['detector.manage'],
      level: string | null = 'sensitive',
    ) =>
      setup(level, capabilities, true, {
        pipelineSchema: tag,
        classifiedColumns,
      });

    // Adding a name can show columns too: a table with none of the old
    // names was protected whole, and with the new one only that column is.
    it.each([
      ['narrowing', [], ['notes']],
      ['removing a column', ['notes', 'salary'], ['notes']],
      ['adding a column', ['notes'], ['notes', 'salary']],
    ])('%s needs data.unmask', async (_name, from, to) => {
      const refused = on(from);
      await expect(
        refused.service.update('d-1', { classifiedColumns: to }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(refused.prisma.customDetector.update).not.toHaveBeenCalled();
      // Nor together with a higher level.
      await expect(
        refused.service.update('d-1', {
          columnClassification: 'secret',
          classifiedColumns: to,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const allowed = on(from, ['detector.manage', 'data.unmask']);
      const saved = await allowed.service.update('d-1', {
        classifiedColumns: to,
      });
      expect(saved.classifiedColumns).toEqual(to);
    });

    it('anyone who manages detectors may protect every column again', async () => {
      const { service } = on(['notes']);
      const saved = await service.update('d-1', { classifiedColumns: [] });
      expect(saved.classifiedColumns).toEqual([]);
    });

    it('anyone may save the same columns, or choose them with a first level', async () => {
      const same = on(['Notes', 'Salary']);
      await same.service.update('d-1', {
        classifiedColumns: ['salary', 'notes'],
      });
      const first = on([], ['detector.manage'], null);
      await first.service.update('d-1', {
        columnClassification: 'sensitive',
        classifiedColumns: ['notes'],
      });
      expect(first.prisma.customDetector.update).toHaveBeenCalledTimes(1);
    });

    it('turning it into one that finds its own columns needs data.unmask', async () => {
      const refused = on([]);
      await expect(
        refused.service.update('d-1', { pipelineSchema: regex }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const gliner = setup('sensitive', ['detector.manage'], true, {
        pipelineSchema: {
          type: 'GLINER2',
          entities: {},
          classification: { kind: { labels: ['hr', 'other'] } },
        },
      });
      await expect(
        gliner.service.update('d-1', {
          pipelineSchema: {
            type: 'GLINER2',
            entities: { person: { description: 'A person' } },
          },
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
