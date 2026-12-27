import type { AudienceEntry } from './notification-audience.service';
import type { NotificationKind } from './notification-catalog';
import { NotificationRecipientsService } from './notification-recipients.service';

const NS = 'ns-1';

interface World {
  follows?: { actorRef: string; level: string }[];
  off?: { actorRef: string; channel: string }[];
  /** Who cannot come in at all. */
  refused?: string[];
  /** Who comes in, but sees no assets, sources or products. */
  blind?: string[];
  /** Of those: who reads the data of the whole workspace. */
  readers?: string[];
  grants?: Record<string, object[]>;
}

function build({
  follows = [],
  off = [],
  refused = [],
  blind = [],
  readers = [],
  grants = {},
}: World = {}) {
  const members: Record<string, string[]> = {
    finance: ['ann', 'bob'],
    payroll: ['bob', 'cem'],
    audit: ['dee'],
  };
  const identity = {
    membership: {
      groups: jest.fn().mockResolvedValue([
        { id: 'finance', parentId: null },
        { id: 'payroll', parentId: 'finance' },
        { id: 'audit', parentId: null },
      ]),
      groupMemberIds: jest.fn((_org: string, id: string) =>
        Promise.resolve(members[id] ?? []),
      ),
    },
    accessOf: jest.fn((sub: string) =>
      Promise.resolve(
        refused.includes(sub)
          ? { refused: 'NO_ACCESS' }
          : {
              capabilities: new Set(
                blind.includes(sub)
                  ? [
                      'notification.view',
                      ...(readers.includes(sub) ? ['data.query'] : []),
                    ]
                  : ['notification.view', 'asset.view', 'source.view'],
              ),
              grants: grants[sub] ?? [],
            },
      ),
    ),
  };
  const service = new NotificationRecipientsService(
    {
      notificationFollow: { findMany: jest.fn().mockResolvedValue(follows) },
      notificationOptOut: { findMany: jest.fn().mockResolvedValue(off) },
      asset: { findUnique: jest.fn().mockResolvedValue({ sourceId: 's1' }) },
    } as any,
    {
      workspaceTenancy: jest.fn().mockResolvedValue({ tenantId: 't1' }),
      tenantById: jest.fn().mockResolvedValue({ orgId: 'org' }),
    } as any,
    identity as any,
  );
  const resolve = (
    to: AudienceEntry[],
    kind: NotificationKind = 'asset_quality',
    except: string | null = null,
  ) =>
    service.resolve(
      { kind, subjectType: 'asset', subjectId: 'a1', audience: { to, except } },
      NS,
    );
  return { resolve, identity };
}

const refs = (people: { actorRef: string }[]) =>
  people.map((person) => person.actorRef).sort();

describe('NotificationRecipientsService', () => {
  it('tells everyone in a group and its subgroups, each once', async () => {
    const people = await build().resolve([
      { ref: 'group:finance', reason: 'reader' },
      { ref: 'user:bob', reason: 'owner' },
    ]);
    expect(refs(people)).toEqual(['user:ann', 'user:bob', 'user:cem']);
    // In two groups and named: told as the owner.
    expect(people.find((p) => p.actorRef === 'user:bob')?.reason).toBe('owner');
  });

  it('leaves out who caused it', async () => {
    const people = await build().resolve(
      [{ ref: 'group:finance', reason: 'reader' }],
      'asset_quality',
      'user:ann',
    );
    expect(refs(people)).toEqual(['user:bob', 'user:cem']);
  });

  it('adds followers and leaves out who muted it', async () => {
    const people = await build({
      follows: [
        { actorRef: 'user:eve', level: 'follow' },
        { actorRef: 'user:ann', level: 'mute' },
      ],
    }).resolve([{ ref: 'user:ann', reason: 'owner' }]);
    expect(people).toEqual([
      { actorRef: 'user:eve', reason: 'follower', inApp: true, email: true },
    ]);
  });

  it('asks whoever decides although they muted it, and no follower', async () => {
    const people = await build({
      follows: [
        { actorRef: 'user:eve', level: 'follow' },
        { actorRef: 'user:ann', level: 'mute' },
      ],
    }).resolve([{ ref: 'user:ann', reason: 'decider' }], 'access_requests');
    expect(refs(people)).toEqual(['user:ann']);
  });

  it('respects each switch on its own', async () => {
    const people = await build({
      off: [
        { actorRef: 'user:ann', channel: 'email' },
        { actorRef: 'user:bob', channel: 'app' },
        { actorRef: 'user:cem', channel: 'app' },
        { actorRef: 'user:cem', channel: 'email' },
      ],
    }).resolve([{ ref: 'group:finance', reason: 'reader' }]);
    expect(people).toEqual([
      { actorRef: 'user:ann', reason: 'reader', inApp: true, email: false },
      { actorRef: 'user:bob', reason: 'reader', inApp: false, email: true },
    ]);
  });

  it('never emails a kind that stays in the app', async () => {
    const people = await build().resolve(
      [{ ref: 'user:ann', reason: 'starter' }],
      'source_first_scan',
    );
    expect(people).toEqual([expect.objectContaining({ email: false })]);
  });

  it('checks what each may see now', async () => {
    const people = await build({
      refused: ['ann'],
      blind: ['bob', 'cem'],
      grants: {
        // Data access to this very table, without a role in the workspace.
        cem: [
          { scopeType: 'asset', scopeId: `${NS}/a1`, roleKey: 'data-reader' },
        ],
      },
    }).resolve([{ ref: 'group:finance', reason: 'reader' }]);
    expect(refs(people)).toEqual(['user:cem']);
  });

  it('counts data access to the whole workspace or the source', async () => {
    const grant = (scopeType: string, scopeId: string) => [
      { scopeType, scopeId, roleKey: 'data-reader' },
    ];
    const people = await build({
      blind: ['ann', 'bob', 'cem'],
      readers: ['ann'],
      grants: {
        bob: grant('source', `${NS}/s1`),
        cem: grant('source', `${NS}/s2`),
      },
    }).resolve([{ ref: 'group:finance', reason: 'reader' }]);
    expect(refs(people)).toEqual(['user:ann', 'user:bob']);
  });

  it('asks for a group once, although it is named twice', async () => {
    const { resolve, identity } = build();
    const people = await resolve([
      { ref: 'group:finance', reason: 'reader' },
      { ref: 'group:payroll', reason: 'steward' },
    ]);
    expect(identity.membership.groupMemberIds).toHaveBeenCalledTimes(2);
    expect(people.find((p) => p.actorRef === 'user:cem')?.reason).toBe(
      'steward',
    );
  });

  it('is nobody for a group that is gone', async () => {
    const people = await build().resolve([
      { ref: 'group:deleted', reason: 'reader' },
    ]);
    expect(people).toEqual([]);
  });

  it('is asked again when the identity server is away', async () => {
    const { resolve, identity } = build();
    identity.accessOf.mockRejectedValue(new Error('away'));
    await expect(
      resolve([{ ref: 'user:ann', reason: 'owner' }]),
    ).rejects.toThrow('away');
  });
});
