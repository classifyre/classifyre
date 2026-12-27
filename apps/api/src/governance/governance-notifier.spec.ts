import {
  audience,
  type AudienceEntry,
} from '../notifications/notification-audience.service';
import { NotificationEvent } from '../types/notification.types';
import { GovernanceNotifier } from './governance-notifier';

const EVERYONE: AudienceEntry[] = [
  { ref: 'user:olga', reason: 'owner' },
  { ref: 'user:sam', reason: 'steward' },
  { ref: 'group:readers', reason: 'reader' },
];

function build({ products = [] as { id: string }[] } = {}) {
  const notifications = {
    notify: jest.fn().mockResolvedValue(undefined),
    settle: jest.fn().mockResolvedValue(undefined),
  };
  const notifier = new GovernanceNotifier(
    { dataProduct: { findMany: jest.fn().mockResolvedValue(products) } } as any,
    notifications as any,
    {
      participants: jest.fn((type: string) =>
        Promise.resolve(
          type === 'asset'
            ? [...EVERYONE, { ref: 'user:dba', reason: 'custodian' }]
            : EVERYONE,
        ),
      ),
      teamOf: jest.fn().mockResolvedValue(EVERYONE.slice(0, 2)),
      rolesOfAsset: jest
        .fn()
        .mockResolvedValue([
          ...EVERYONE.slice(0, 2),
          { ref: 'user:dba', reason: 'custodian' },
        ]),
      workspaceOwners: jest
        .fn()
        .mockResolvedValue(audience(['group:owners'], 'workspace_owner')),
    } as any,
  );
  const last = () => notifications.notify.mock.calls.at(-1)?.[0];
  return { notifier, notifications, last };
}

const PRODUCT = { dataProductId: 'p1', dataProductName: 'Orders' };

describe('governance notifications', () => {
  it('tells everyone a Data Product concerns about a new version', async () => {
    const { notifier, last } = build();
    await notifier.dataProductMainVersion({
      ...PRODUCT,
      version: '2.0.0',
      previous: '1.0.0',
      previousAddress: null,
      actorRef: 'user:olga',
    });
    expect(last()).toMatchObject({
      to: EVERYONE,
      title: 'Orders now gives version 2.0.0',
      subject: { type: 'data_product', id: 'p1', name: 'Orders' },
      actorRef: 'user:olga',
    });
  });

  it('says in one message what broke and that it is no longer certified', async () => {
    const { notifier, last } = build();
    await notifier.dataProductHealth({
      ...PRODUCT,
      status: 'degraded',
      problems: [
        { kind: 'upstream_quality', table: 'erp.orders', rule: 'Fresh' },
        { kind: 'upstream_quality', table: 'erp.orders', rule: 'Fresh' },
        { kind: 'not_measured', table: 'erp.items', rule: 'Complete' },
      ],
      certification: 'suspended',
      teamTold: false,
    });
    expect(last()).toMatchObject({
      to: EVERYONE,
      title: 'Orders has a quality problem',
      message:
        'erp.orders fails "Fresh".\n"Complete" could not be measured on erp.items.\nIts certification is suspended until then.',
    });
  });

  it('leaves the team out when it was told more exactly', async () => {
    const { notifier, last } = build();
    await notifier.dataProductHealth({
      ...PRODUCT,
      status: 'blocked',
      problems: [],
      certification: null,
      teamTold: true,
    });
    expect(last().to).toEqual([{ ref: 'group:readers', reason: 'reader' }]);
  });

  it('tells a failing rule once: as the health of the product, when it has one', async () => {
    const failing = {
      assetId: 'a1',
      assetName: 'orders',
      sourceId: 's1',
      ruleKey: 'fresh',
      ruleName: 'Fresh',
      severity: 'HIGH' as const,
      text: '29 hours old — Fresh',
      findingId: 'f1',
    };
    const alone = build();
    await alone.notifier.qualityFailing(failing);
    expect(alone.last().to).toHaveLength(4);
    // Measured values stay in the app.
    expect(alone.last().emailMessage).not.toContain('29');

    const withProduct = build({ products: [{ id: 'p1' }] });
    await withProduct.notifier.qualityFailing(failing);
    expect(withProduct.last().to).toEqual([
      { ref: 'user:dba', reason: 'custodian' },
    ]);
  });

  it('asks the workspace’s owners when a table has none', async () => {
    const { notifier, last } = build();
    const request = {
      requestId: 'r1',
      targetName: 'orders',
      targetPath: '/assets/a1',
      sourceId: 's1',
      requesterName: 'Ines',
      requesterRef: 'user:ines',
      reason: 'Report',
    };
    await notifier.accessRequested({ ...request, to: ['user:olga'] });
    expect(last()).toMatchObject({
      to: [{ ref: 'user:olga', reason: 'decider' }],
      actionKey: 'data-access:r1',
    });
    await notifier.accessRequested({ ...request, to: [] });
    expect(last().to).toEqual([{ ref: 'group:owners', reason: 'decider' }]);
  });

  it('ends the question when it is answered', async () => {
    const { notifier, notifications, last } = build();
    await notifier.dataProductAccessDecided({
      ...PRODUCT,
      requesterRef: 'user:ines',
      groupName: 'Readers',
      approved: true,
      note: null,
      deciderRef: 'user:olga',
      requestId: 'r2',
    });
    expect(notifications.settle).toHaveBeenCalledWith('product-access:r2');
    expect(last().to).toEqual([{ ref: 'user:ines', reason: 'requester' }]);

    await notifier.dataProductConsentDecided({
      ...PRODUCT,
      inputAssetId: 'a1',
      inputName: 'orders',
      approved: false,
      note: null,
      requesterRef: 'user:sam',
      deciderRef: 'user:olga',
    });
    expect(notifications.settle).toHaveBeenLastCalledWith('consent:p1:a1');
  });

  it('names a role to a person and to a group', async () => {
    const { notifier, last } = build();
    const role = {
      scope: 'source' as const,
      id: 's1',
      name: 'ERP',
      role: 'CUSTODIAN' as const,
      actorRef: 'user:olga',
    };
    await notifier.roleAssigned({ ...role, principalRef: 'group:dba' });
    expect(last()).toMatchObject({
      event: NotificationEvent.GOVERNANCE_ROLE_ASSIGNED,
      title: 'Your group is now custodian of ERP',
      to: [{ ref: 'group:dba', reason: 'named' }],
    });
    await notifier.roleAssigned({ ...role, principalRef: 'user:sam' });
    expect(last().title).toBe('You are now custodian of ERP');
  });
});
