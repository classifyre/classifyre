import { CLS_PERSON } from '../identity/iam-access-policy';
import { LISTED_SOURCES } from '../source-filters';
import { NotificationPreferencesService } from './notification-preferences.service';

const LEA = { actorRef: 'user:lea', groupIds: ['readers'] };

function build({
  capabilities = ['notification.view', 'data_product.view', 'source.view'],
  open = {},
  optOuts = [] as { kind: string; channel: string }[],
  level = null as string | null,
  participants = [] as { ref: string; reason: string }[],
} = {}) {
  const prisma = {
    notificationOptOut: {
      findMany: jest.fn().mockResolvedValue(optOuts),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    notificationFollow: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(level ? { level } : null),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    asset: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'a1', name: 'Bookings', sourceId: 's1' }]),
    },
    source: {
      findMany: jest.fn().mockResolvedValue([{ id: 's1', name: 'Orders' }]),
    },
  };
  const values: Record<string, unknown> = {
    [CLS_PERSON]: LEA,
  };
  const service = new NotificationPreferencesService(
    prisma as any,
    { isActive: () => true, get: (key: string) => values[key] } as any,
    { current: () => ({}) } as any,
    { participants: jest.fn().mockResolvedValue(participants) } as any,
    { enabled: true } as any,
    {
      capabilities: () => Promise.resolve(new Set(capabilities)),
      resourceGrants: () => ({ assetIds: [], sourceIds: [], ...open }),
    } as any,
    {
      membership: {
        membership: () => Promise.resolve({ email: 'lea@example.com' }),
      },
    } as any,
  );
  const kinds = async () =>
    (await service.preferences()).kinds.map(({ kind }) => kind as string);
  return { service, prisma, kinds };
}

describe('NotificationPreferencesService', () => {
  it('offers only what the person may see, all of it on', async () => {
    const { service, kinds } = build({
      capabilities: ['notification.view', 'data_product.view'],
    });
    expect(await kinds()).toContain('data_product_versions');
    expect(await kinds()).not.toContain('asset_quality');
    expect(await kinds()).not.toContain('source_scans');
    for (const row of (await service.preferences()).kinds) {
      expect(row.app).toBe(true);
      expect(row.email).not.toBe(false);
    }
  });

  it('offers what comes with access to data alone', async () => {
    const capabilities = ['notification.view'];
    const table = await build({
      capabilities,
      open: { assetIds: ['a1'] },
    }).kinds();
    expect(table).toContain('asset_quality');
    expect(table).not.toContain('source_scans');
    const source = await build({
      capabilities,
      open: { sourceIds: ['s1'] },
    }).kinds();
    expect(source).toContain('asset_quality');
    expect(source).toContain('source_scans');
    const reader = await build({
      capabilities: ['notification.view', 'data.query'],
    }).kinds();
    expect(reader).toEqual(expect.arrayContaining(source));
  });

  it('keeps only what is switched off', async () => {
    const { service, prisma } = build({
      optOuts: [{ kind: 'data_product_versions', channel: 'email' }],
    });
    const { kinds } = await service.preferences();
    expect(
      kinds.find(({ kind }) => kind === 'data_product_versions'),
    ).toMatchObject({ app: true, email: false });

    await service.setKind('data_product_health', { app: false });
    expect(prisma.notificationOptOut.createMany).toHaveBeenCalledTimes(1);
    await service.setKind('data_product_health', { app: true });
    expect(prisma.notificationOptOut.deleteMany).toHaveBeenCalledTimes(1);
    await expect(service.setKind('nonsense', { app: true })).rejects.toThrow();
    await expect(service.setKind('cases', { email: true })).rejects.toThrow();
  });

  it.each([
    // [has a part in it, chose, is told, why]
    [false, null, false, null],
    [false, 'follow', true, 'follower'],
    [true, null, true, 'reader'],
    [true, 'mute', false, 'reader'],
  ])(
    'part: %s, chose: %s -> told: %s',
    async (part, level, receiving, reason) => {
      const { service } = build({
        level,
        participants: part ? [{ ref: 'group:readers', reason: 'reader' }] : [],
      });
      expect(await service.followState('source', 's1')).toMatchObject({
        level,
        participant: part,
        receiving,
        reason,
      });
    },
  );

  it('does not follow what the person may not see', async () => {
    const { service } = build({ capabilities: ['notification.view'] });
    await expect(service.setFollow('source', 's1', 'follow')).rejects.toThrow(
      'Not found.',
    );
  });

  it('follows an asset of a source the person may read', async () => {
    const world = {
      capabilities: ['notification.view'],
      open: { sourceIds: ['s1'] },
    };
    await expect(
      build(world).service.setFollow('asset', 'a1', 'follow'),
    ).resolves.toMatchObject({ participant: false });
    await expect(
      build({ ...world, open: { sourceIds: ['s2'] } }).service.setFollow(
        'asset',
        'a1',
        'follow',
      ),
    ).rejects.toThrow('Not found.');
  });

  it('leaves the source a workflow keeps its results in to the workflow', async () => {
    const { service, prisma } = build();
    await service.followState('source', 's1');
    expect(prisma.source.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ id: { in: ['s1'] } }, LISTED_SOURCES] },
      }),
    );
  });
});
