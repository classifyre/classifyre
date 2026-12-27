import { CLS_PERSON } from '../identity/iam-access-policy';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { NotificationPreferencesService } from './notification-preferences.service';

const LEA = { actorRef: 'user:lea', groupIds: ['readers'] };

function build({
  capabilities = ['notification.view', 'data_product.view'],
  grants = [] as { roleKey: string; scopeType: string; scopeId: string }[],
  optOuts = [] as { kind: string; channel: string }[],
  level = null as string | null,
  participants = [] as { ref: string; reason: string }[],
  allowed = true,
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
    source: {
      findMany: jest.fn().mockResolvedValue([{ id: 's1', name: 'Orders' }]),
    },
  };
  const values: Record<string, unknown> = {
    [CLS_PERSON]: LEA,
    [CLS_NAMESPACE_ID]: 'ws',
  };
  const service = new NotificationPreferencesService(
    prisma as any,
    { isActive: () => true, get: (key: string) => values[key] } as any,
    { current: () => ({}) } as any,
    { participants: jest.fn().mockResolvedValue(participants) } as any,
    { enabled: true } as any,
    {
      capabilities: () => Promise.resolve(new Set(capabilities)),
      check: () => Promise.resolve({ allow: allowed }),
    } as any,
    {
      accessOf: () =>
        Promise.resolve({ capabilities: new Set(capabilities), grants }),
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
    const { service, kinds } = build();
    expect(await kinds()).toContain('data_product_versions');
    expect(await kinds()).not.toContain('asset_quality');
    expect(await kinds()).not.toContain('source_scans');
    for (const row of (await service.preferences()).kinds) {
      expect(row.app).toBe(true);
      expect(row.email).not.toBe(false);
    }
  });

  it('offers what comes with access to a single table or source', async () => {
    const grant = (scopeType: string) => ({
      roleKey: 'data-reader',
      scopeType,
      scopeId: 'ws/x',
    });
    const table = await build({ grants: [grant('asset')] }).kinds();
    expect(table).toContain('asset_quality');
    expect(table).not.toContain('source_scans');
    const source = await build({ grants: [grant('source')] }).kinds();
    expect(source).toContain('asset_quality');
    expect(source).toContain('source_scans');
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
    const { service } = build({ allowed: false });
    await expect(service.setFollow('source', 's1', 'follow')).rejects.toThrow(
      'Not found.',
    );
  });
});
