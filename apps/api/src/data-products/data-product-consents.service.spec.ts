import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { consentForOtherTeam } from '../data-query/data-product-resolver';
import { DataProductConsentsService } from './data-product-consents.service';

const PRODUCT = {
  id: 'dp-1',
  slug: 'churn',
  name: 'Churn',
  ownerUserRef: 'user:alice',
  stewardUserRefs: [],
  owningGroupId: 'grp-data',
};
const alice = { actorRef: 'user:alice', groupIds: ['grp-data'] };
const olga = { actorRef: 'user:olga', groupIds: ['grp-sales'] };

function harness(options: {
  roles?: { scopeId: string; role: string; principalRef: string }[];
  govern?: boolean;
  /** Tables a group reads by itself. */
  groupReads?: string[];
}) {
  const rows: Record<string, unknown>[] = [];
  const prisma = {
    governanceRole: {
      findMany: jest.fn(() =>
        Promise.resolve(
          (options.roles ?? []).map((r) => ({
            scopeType: 'ASSET',
            dateOut: null,
            ...r,
          })),
        ),
      ),
    },
    dataProductOutputPort: { findMany: jest.fn(() => Promise.resolve([])) },
    dataProductInputConsent: {
      findMany: jest.fn(() => Promise.resolve(rows.map((r) => ({ ...r })))),
      upsert: jest.fn(
        (args: {
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const found = rows.find((r) => r.assetId === args.create.assetId);
          if (found) Object.assign(found, args.update);
          else rows.push({ id: `c-${rows.length + 1}`, ...args.create });
          return Promise.resolve({
            ...rows.find((r) => r.assetId === args.create.assetId),
          });
        },
      ),
      update: jest.fn(
        (args: { where: { id: string }; data: Record<string, unknown> }) => {
          const found = rows.find((r) => r.id === args.where.id);
          if (found) Object.assign(found, args.data);
          return Promise.resolve({ ...found });
        },
      ),
      updateMany: jest.fn(
        (args: {
          where: { id: string; status: string };
          data: Record<string, unknown>;
        }) => {
          const found = rows.find(
            (r) => r.id === args.where.id && r.status === args.where.status,
          );
          if (found) Object.assign(found, args.data);
          return Promise.resolve({ count: found ? 1 : 0 });
        },
      ),
    },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const events = { record: jest.fn(() => Promise.resolve()) };
  const notifier = {
    dataProductConsentRequested: jest.fn(() => Promise.resolve()),
    dataProductConsentDecided: jest.fn(() => Promise.resolve()),
  };
  const service = new DataProductConsentsService(
    prisma as never,
    { current: () => ({ ref: null }) } as never,
    { resolve: () => Promise.resolve([{ displayName: 'Alice' }]) } as never,
    audit as never,
    {
      tables: () =>
        Promise.resolve({
          tables: ['orders', 'raw'].map((name) => ({
            assetId: name,
            sourceId: 'erp',
            sqlName: `erp.public.${name}`,
          })),
        }),
    } as never,
    {
      principalForGroup: (id: string) =>
        Promise.resolve({ person: { groupIds: new Set([id, 'grp-parent']) } }),
      catalogForGroup: () =>
        Promise.resolve({
          sources: [
            {
              tables: (options.groupReads ?? []).map((assetId) => ({
                assetId,
                canQuery: true,
              })),
            },
          ],
        }),
    } as never,
    notifier as never,
    {
      check: () => Promise.resolve({ allow: options.govern ?? false }),
    } as never,
    events as never,
  );
  const operations = () =>
    (audit.record.mock.calls as unknown as [{ operation: string }][]).map(
      ([e]) => e.operation,
    );
  return { service, rows, audit, events, notifier, operations };
}

const owned = {
  roles: [{ scopeId: 'orders', role: 'OWNER', principalRef: 'user:olga' }],
};

describe('DataProductConsentsService', () => {
  it('an ungoverned table needs no answer and leaves no record', async () => {
    const h = harness({});
    const states = await h.service.record(PRODUCT, ['raw'], alice, {
      ask: true,
    });
    expect(states.get('raw')).toMatchObject({
      kind: 'catalog_asset',
      status: 'not_required',
      reason: 'ungoverned',
    });
    expect(h.rows).toEqual([]);
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('approves by itself when the person is a participant, and logs why once', async () => {
    const h = harness({
      roles: [
        { scopeId: 'orders', role: 'OWNER', principalRef: 'user:olga' },
        { scopeId: 'orders', role: 'STEWARD', principalRef: 'user:alice' },
      ],
    });
    await h.service.record(PRODUCT, ['orders'], alice);
    await h.service.record(PRODUCT, ['orders'], alice);
    expect(h.rows).toEqual([
      expect.objectContaining({
        status: 'auto_approved',
        reason: 'person_role',
        basisRole: 'STEWARD',
        basisRef: 'user:alice',
      }),
    ]);
    expect(h.operations()).toEqual(['data-products.consent.auto-approve']);
    expect(h.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        resources: expect.arrayContaining(['asset:orders']),
        changes: expect.arrayContaining([
          { field: 'reason', to: 'person_role' },
          { field: 'role', to: 'STEWARD' },
        ]),
      }),
    );
    expect(h.notifier.dataProductConsentRequested).not.toHaveBeenCalled();
  });

  it('a group above the owning group counts as its participant', async () => {
    const h = harness({
      roles: [
        { scopeId: 'orders', role: 'OWNER', principalRef: 'user:olga' },
        {
          scopeId: 'orders',
          role: 'CUSTODIAN',
          principalRef: 'group:grp-parent',
        },
      ],
    });
    const states = await h.service.record(PRODUCT, ['orders'], alice);
    expect(states.get('orders')).toMatchObject({
      status: 'auto_approved',
      reason: 'group_role',
      basisRef: 'group:grp-parent',
    });
  });

  it('asks the owner once, and only when told to', async () => {
    const h = harness(owned);
    await h.service.record(PRODUCT, ['orders'], alice);
    expect(h.rows).toEqual([]);
    await h.service.record(PRODUCT, ['orders'], alice, {
      ask: true,
      note: 'For churn',
    });
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    expect(h.notifier.dataProductConsentRequested).toHaveBeenCalledTimes(1);
    expect(h.notifier.dataProductConsentRequested).toHaveBeenCalledWith(
      expect.objectContaining({
        inputName: 'erp.public.orders',
        ownerRefs: ['user:olga'],
        note: 'For churn',
      }),
    );
    expect(h.operations()).toEqual(['data-products.consent.request']);
  });

  it('the owner approves: recorded, logged, the team is told', async () => {
    const h = harness(owned);
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await h.service.decide(PRODUCT, 'orders', olga, 'approve', null);
    expect(h.rows[0]).toMatchObject({
      status: 'approved',
      reason: 'owner_decision',
      decidedBy: 'user:olga',
    });
    expect(await h.service.givenTo('dp-1')).toEqual(['orders']);
    expect(h.operations()).toEqual([
      'data-products.consent.request',
      'data-products.consent.approve',
    ]);
    expect(h.notifier.dataProductConsentDecided).toHaveBeenCalledWith(
      expect.objectContaining({
        approved: true,
        inputAssetId: 'orders',
        requesterRef: 'user:alice',
      }),
    );
  });

  it('a refusal needs a reason, and asking again keeps the refusal on record', async () => {
    const h = harness(owned);
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await expect(
      h.service.decide(PRODUCT, 'orders', olga, 'reject', ' '),
    ).rejects.toThrow(BadRequestException);
    await h.service.decide(PRODUCT, 'orders', olga, 'reject', 'Use the view');
    expect(h.rows[0]).toMatchObject({
      status: 'rejected',
      note: 'Use the view',
    });
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    expect(h.rows[0]).toMatchObject({
      status: 'pending',
      decidedBy: 'user:olga',
    });
    expect(h.rows[0].decidedAt).toBeInstanceOf(Date);
  });

  it('is not decided by the asking team, nor for a table nobody asked for', async () => {
    const h = harness(owned);
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await expect(
      h.service.decide(PRODUCT, 'orders', alice, 'approve', null),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      h.service.decide(PRODUCT, 'raw', olga, 'approve', null),
    ).rejects.toThrow(NotFoundException);
  });

  it('handing the product to another group does not hand over the tables', async () => {
    const h = harness(owned);
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await h.service.decide(PRODUCT, 'orders', olga, 'approve', null);
    await expect(
      h.service.assertGroupChange(PRODUCT, 'grp-other', alice),
    ).rejects.toThrow(ConflictException);
    await expect(
      h.service.assertGroupChange(PRODUCT, 'grp-data', alice),
    ).resolves.toBeUndefined();

    const reads = harness({ ...owned, groupReads: ['orders'] });
    await reads.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await reads.service.decide(PRODUCT, 'orders', olga, 'approve', null);
    await expect(
      reads.service.assertGroupChange(PRODUCT, 'grp-other', alice),
    ).resolves.toBeUndefined();
  });

  it('an automatic approval is for its team too: a move asks the owner again', async () => {
    const h = harness({
      roles: [
        { scopeId: 'orders', role: 'OWNER', principalRef: 'user:olga' },
        { scopeId: 'orders', role: 'STEWARD', principalRef: 'group:grp-data' },
      ],
    });
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    expect(h.rows[0]).toMatchObject({
      status: 'auto_approved',
      approvedOwningGroupId: 'grp-data',
    });

    // Moved by someone of the new team, who answers for nothing.
    const bob = { actorRef: 'user:bob', groupIds: ['grp-other'] };
    const moved = { ...PRODUCT, owningGroupId: 'grp-other' };
    await h.service.record(moved, ['orders'], bob, { ask: true });
    // Still given to the old team: reads pause until the owner agrees.
    expect(h.rows[0]).toMatchObject({
      status: 'auto_approved',
      approvedOwningGroupId: 'grp-data',
      pendingChange: expect.objectContaining({
        reason: 'owning_group_changed',
        owningGroupId: 'grp-other',
      }),
    });
    expect(
      consentForOtherTeam(
        h.rows[0] as { status: string; approvedOwningGroupId: string },
        'grp-other',
      ),
    ).toBe(true);
    expect(h.notifier.dataProductConsentRequested).toHaveBeenCalled();
    expect((await h.service.pendingFor(olga)).map((r) => r.assetId)).toEqual([
      'orders',
    ]);

    await h.service.decide(moved, 'orders', olga, 'approve', null);
    expect(h.rows[0]).toMatchObject({
      status: 'approved',
      approvedOwningGroupId: 'grp-other',
    });
  });

  it('a move to a team that answers for the table itself is approved again automatically', async () => {
    const h = harness({
      roles: [
        { scopeId: 'orders', role: 'OWNER', principalRef: 'user:olga' },
        { scopeId: 'orders', role: 'STEWARD', principalRef: 'group:grp-data' },
        { scopeId: 'orders', role: 'STEWARD', principalRef: 'group:grp-ops' },
      ],
    });
    await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
    await h.service.record(
      { ...PRODUCT, owningGroupId: 'grp-ops' },
      ['orders'],
      { actorRef: 'user:bob', groupIds: ['grp-ops'] },
      { ask: true },
    );
    expect(h.rows[0]).toMatchObject({
      status: 'auto_approved',
      approvedOwningGroupId: 'grp-ops',
    });
  });

  describe('shown', () => {
    it('a question that was asked stays open for the owner who looks at it', async () => {
      const h = harness(owned);
      await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
      const states = await h.service.shown(PRODUCT, ['orders'], olga);
      expect(states.get('orders')).toMatchObject({
        status: 'pending',
        reason: 'awaiting_owner',
        basisRole: null,
      });
    });

    it('an owner who only looks at a draft is not taken for the one who builds it', async () => {
      const h = harness(owned);
      const states = await h.service.shown(PRODUCT, ['orders'], olga);
      expect(states.get('orders')?.status).toBe('pending');
    });

    it('the builder sees that their own role is enough before anything is recorded', async () => {
      const h = harness({
        roles: [
          { scopeId: 'orders', role: 'OWNER', principalRef: 'user:alice' },
        ],
      });
      const states = await h.service.shown(PRODUCT, ['orders'], alice);
      expect(states.get('orders')).toMatchObject({
        status: 'auto_approved',
        reason: 'person_role',
      });
    });

    it('a table nobody owns any more needs no answer, whatever was asked', async () => {
      const h = harness({});
      h.rows.push({
        id: 'c-1',
        assetId: 'raw',
        status: 'pending',
        reason: 'awaiting_owner',
        basisRole: null,
        basisRef: null,
      });
      const states = await h.service.shown(PRODUCT, ['raw'], alice);
      expect(states.get('raw')?.status).toBe('not_required');
    });
  });

  describe('what an owner agreed to (round 2)', () => {
    const usage = (columns: string[] | null) => new Map([['orders', columns]]);
    async function approvedFor(columns: string[], until: Date | null = null) {
      const h = harness(owned);
      await h.service.record(PRODUCT, ['orders'], alice, {
        ask: true,
        usage: usage(columns),
      });
      await h.service.decide(PRODUCT, 'orders', olga, 'approve', null, until);
      return h;
    }

    it('approves the columns and the team that were asked about, until a date', async () => {
      const until = new Date(Date.now() + 30 * 86_400_000);
      const h = await approvedFor(['id', 'total'], until);
      expect(h.rows[0]).toMatchObject({
        status: 'approved',
        approvedColumns: ['id', 'total'],
        approvedOwningGroupId: 'grp-data',
        expiresAt: until,
      });
    });

    it('a new column asks about the change, and the approval keeps serving', async () => {
      const h = await approvedFor(['id']);
      h.notifier.dataProductConsentRequested.mockClear();
      // A filter or a join only: nothing is asked.
      await h.service.record(PRODUCT, ['orders'], alice, {
        ask: true,
        usage: usage(['id']),
      });
      expect(h.notifier.dataProductConsentRequested).not.toHaveBeenCalled();
      const states = await h.service.record(PRODUCT, ['orders'], alice, {
        ask: true,
        usage: usage(['email', 'id']),
      });
      expect(states.get('orders')).toMatchObject({
        status: 'pending',
        reason: 'new_columns',
      });
      expect(h.rows[0]).toMatchObject({
        status: 'approved',
        pendingChange: { reason: 'new_columns', columns: ['email', 'id'] },
      });
      expect(h.notifier.dataProductConsentRequested).toHaveBeenCalledTimes(1);
      expect(await h.service.pendingFor(olga)).toHaveLength(1);
      // Approving the change widens what was agreed to.
      await h.service.decide(PRODUCT, 'orders', olga, 'approve', null);
      expect(h.rows[0]).toMatchObject({
        status: 'approved',
        approvedColumns: ['email', 'id'],
      });
      expect(await h.service.pendingFor(olga)).toHaveLength(0);
    });

    it('a no to a change keeps the approval and stops only the draft', async () => {
      const h = await approvedFor(['id']);
      await h.service.record(PRODUCT, ['orders'], alice, {
        ask: true,
        usage: usage(['email', 'id']),
      });
      await h.service.decide(
        PRODUCT,
        'orders',
        olga,
        'reject',
        'E-mail stays with us',
      );
      expect(h.rows[0]).toMatchObject({ status: 'approved' });
      const states = await h.service.evaluate(
        PRODUCT,
        ['orders'],
        alice,
        false,
        usage(['email', 'id']),
      );
      expect(states.get('orders')?.status).toBe('rejected');
      expect(await h.service.givenTo('dp-1')).toEqual(['orders']);
      // The team hears that the change was refused, not the table.
      expect(h.notifier.dataProductConsentDecided).toHaveBeenLastCalledWith(
        expect.objectContaining({ approved: false, change: true }),
      );
    });

    it('an approval ends in the future, within two years', async () => {
      const h = harness(owned);
      await h.service.record(PRODUCT, ['orders'], alice, { ask: true });
      for (const until of [
        new Date(Date.now() - 1000),
        new Date(Date.now() + 800 * 86_400_000),
      ]) {
        await expect(
          h.service.decide(PRODUCT, 'orders', olga, 'approve', null, until),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('asks again when the approval has ended', async () => {
      const h = await approvedFor(['id']);
      h.rows[0].expiresAt = new Date(Date.now() - 1000);
      const states = await h.service.evaluate(PRODUCT, ['orders'], alice);
      expect(states.get('orders')).toMatchObject({
        status: 'pending',
        reason: 'expired',
      });
    });
  });
});
