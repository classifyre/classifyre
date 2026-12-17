import {
  evaluateConsent,
  mayDecideConsent,
  type ConsentSubject,
} from './data-product-consent-rules';

const role = (
  kind: 'OWNER' | 'STEWARD' | 'CUSTODIAN',
  principalRef: string,
  scopeType: 'ASSET' | 'SOURCE' = 'ASSET',
  dateOut: Date | null = null,
) => ({
  id: `${kind}:${principalRef}`,
  scopeType,
  scopeId: scopeType === 'ASSET' ? 'a1' : 's1',
  role: kind,
  principalRef,
  dateIn: new Date(0),
  dateOut,
  replacedByRef: null,
  assignedBy: null,
  removedBy: null,
});

const subject = (over: Partial<ConsentSubject> = {}): ConsentSubject => ({
  assetId: 'a1',
  roles: [role('OWNER', 'user:olga')],
  upstreamProduct: null,
  ...over,
});

const bob = { actorRef: 'user:bob', groupIds: ['sales'] };
const ask = (
  s: ConsentSubject,
  over: Partial<Parameters<typeof evaluateConsent>[0]> = {},
) =>
  evaluateConsent({
    subject: s,
    person: bob,
    owningGroupIds: ['sales'],
    existing: null,
    ...over,
  });

describe('evaluateConsent', () => {
  it('asks nobody when nobody owns the table', () => {
    expect(ask(subject({ roles: [] }))).toEqual({
      kind: 'catalog_asset',
      status: 'not_required',
      reason: 'ungoverned',
      basisRole: null,
      basisRef: null,
    });
  });

  it('treats a steward without an owner, or a past owner, as ungoverned', () => {
    expect(
      ask(
        subject({
          roles: [
            role('STEWARD', 'user:x'),
            role('OWNER', 'user:y', 'ASSET', new Date(1)),
          ],
        }),
      ).status,
    ).toBe('not_required');
  });

  it('waits for the owner of a governed table', () => {
    expect(ask(subject())).toMatchObject({
      kind: 'governed_asset',
      status: 'pending',
      reason: 'awaiting_owner',
    });
  });

  it.each(['OWNER', 'STEWARD', 'CUSTODIAN'] as const)(
    'approves at once when the person adding it is its %s',
    (kind) => {
      const ref = kind === 'CUSTODIAN' ? 'group:sales' : 'user:bob';
      expect(
        ask(subject({ roles: [role('OWNER', 'user:olga'), role(kind, ref)] }), {
          owningGroupIds: [],
        }),
      ).toMatchObject({
        status: 'auto_approved',
        reason: 'person_role',
        basisRole: kind,
        basisRef: ref,
      });
    },
  );

  it('counts a role on the source as a role on the table', () => {
    expect(
      ask(subject({ roles: [role('OWNER', 'user:bob', 'SOURCE')] })),
    ).toMatchObject({ kind: 'governed_asset', status: 'auto_approved' });
  });

  it('approves at once when the owning group holds a role the person does not', () => {
    expect(
      ask(
        subject({
          roles: [
            role('OWNER', 'user:olga'),
            role('CUSTODIAN', 'group:finance'),
          ],
        }),
        { owningGroupIds: ['finance-eu', 'finance'] },
      ),
    ).toMatchObject({
      status: 'auto_approved',
      reason: 'group_role',
      basisRole: 'CUSTODIAN',
      basisRef: 'group:finance',
    });
  });

  it('asks the other team before one product builds on another', () => {
    const s = subject({
      roles: [role('OWNER', 'user:olga')],
      upstreamProduct: {
        ownerUserRef: 'user:olga',
        stewardUserRefs: ['user:stella'],
        owningGroupId: 'finance',
      },
    });
    expect(ask(s)).toMatchObject({
      kind: 'upstream_output_port',
      status: 'pending',
    });
    expect(ask(s, { owningGroupIds: ['finance'] })).toMatchObject({
      status: 'auto_approved',
      reason: 'group_role',
      basisRole: 'OWNING_GROUP',
      basisRef: 'group:finance',
    });
    expect(
      ask(s, { person: { actorRef: 'user:stella', groupIds: [] } }),
    ).toMatchObject({ status: 'auto_approved', basisRole: 'STEWARD' });
  });

  it('keeps an answer that was given, and asks again after a no only when told to', () => {
    const approved = {
      status: 'approved',
      reason: 'owner_decision',
      basisRole: null,
      basisRef: null,
    };
    const rejected = { ...approved, status: 'rejected' };
    expect(ask(subject(), { existing: approved })).toMatchObject(approved);
    expect(ask(subject(), { existing: rejected })).toMatchObject(rejected);
    expect(
      ask(subject(), { existing: rejected, askAgain: true }),
    ).toMatchObject({ status: 'pending', reason: 'awaiting_owner' });
  });

  it('lets the steward adding it overrule an open question', () => {
    expect(
      ask(subject({ roles: [role('OWNER', 'user:bob')] }), {
        existing: {
          status: 'pending',
          reason: 'awaiting_owner',
          basisRole: null,
          basisRef: null,
        },
      }),
    ).toMatchObject({ status: 'auto_approved' });
  });
});

describe('mayDecideConsent', () => {
  it('is for owners and stewards, not custodians', () => {
    const s = subject({
      roles: [
        role('OWNER', 'user:olga'),
        role('STEWARD', 'group:stewards'),
        role('CUSTODIAN', 'group:sales'),
      ],
    });
    expect(mayDecideConsent(s, bob)).toBe(false);
    expect(mayDecideConsent(s, { actorRef: 'user:olga', groupIds: [] })).toBe(
      true,
    );
    expect(
      mayDecideConsent(s, { actorRef: 'user:x', groupIds: ['stewards'] }),
    ).toBe(true);
  });

  it('includes the stewards of the upstream product', () => {
    const s = subject({
      upstreamProduct: {
        ownerUserRef: 'user:olga',
        stewardUserRefs: ['user:stella'],
        owningGroupId: 'finance',
      },
    });
    expect(mayDecideConsent(s, { actorRef: 'user:stella', groupIds: [] })).toBe(
      true,
    );
  });
});
