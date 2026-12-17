import type { GovernancePerson, RoleRow } from '../governance/governance-rules';

/**
 * Whether a Data Product may use a table (design 2026-12-17): nobody is asked
 * for a table nobody owns; whoever answers for it already, as a person or as
 * the product's team, is not asked either; everyone else waits for its owner.
 * Free of the database so it can be tested on its own.
 */
export type ConsentInputKind =
  'catalog_asset' | 'governed_asset' | 'upstream_output_port';

export type ConsentStatus =
  'not_required' | 'auto_approved' | 'pending' | 'approved' | 'rejected';

export type ConsentReason =
  | 'ungoverned'
  | 'person_role'
  | 'group_role'
  | 'awaiting_owner'
  | 'owner_decision'
  | 'existing_use';

export type ConsentBasisRole =
  'OWNER' | 'STEWARD' | 'CUSTODIAN' | 'OWNING_GROUP';

export interface ConsentSubject {
  assetId: string;
  /** Governance roles on the table and on its source. */
  roles: readonly RoleRow[];
  /** Set when the table is an Output Port of another Data Product. */
  upstreamProduct: {
    ownerUserRef: string;
    stewardUserRefs: readonly string[];
    owningGroupId: string | null;
  } | null;
}

export interface ConsentAnswer {
  status: string;
  reason: string;
  basisRole: string | null;
  basisRef: string | null;
}

export interface ConsentEvaluation {
  kind: ConsentInputKind;
  status: ConsentStatus;
  reason: ConsentReason;
  basisRole: ConsentBasisRole | null;
  basisRef: string | null;
}

/** The statuses that let a product read its input. */
export const CONSENT_GIVEN: readonly string[] = ['approved', 'auto_approved'];

interface Holder {
  role: ConsentBasisRole;
  ref: string;
}

/** Everyone who takes part in the table, strongest role first. */
function participants(subject: ConsentSubject): Holder[] {
  const open = subject.roles.filter((row) => row.dateOut === null);
  const of = (kind: RoleRow['role']): Holder[] =>
    open
      .filter((row) => row.role === kind)
      .map((row) => ({ role: kind, ref: row.principalRef }));
  const upstream = subject.upstreamProduct;
  return [
    ...of('OWNER'),
    ...(upstream
      ? [{ role: 'OWNER' as const, ref: upstream.ownerUserRef }]
      : []),
    ...of('STEWARD'),
    ...(upstream?.stewardUserRefs ?? []).map((ref) => ({
      role: 'STEWARD' as const,
      ref,
    })),
    ...of('CUSTODIAN'),
    ...(upstream?.owningGroupId
      ? [
          {
            role: 'OWNING_GROUP' as const,
            ref: `group:${upstream.owningGroupId}`,
          },
        ]
      : []),
  ];
}

const refsOf = (person: GovernancePerson | null): Set<string> =>
  new Set(
    person
      ? [person.actorRef, ...person.groupIds.map((id) => `group:${id}`)]
      : [],
  );

export function consentKind(subject: ConsentSubject): ConsentInputKind {
  if (subject.upstreamProduct) return 'upstream_output_port';
  return subject.roles.some(
    (row) => row.role === 'OWNER' && row.dateOut === null,
  )
    ? 'governed_asset'
    : 'catalog_asset';
}

/** Who already answers for the table: the person first, then the team. */
export function consentBasis(
  subject: ConsentSubject,
  person: GovernancePerson | null,
  owningGroupIds: readonly string[],
): { reason: 'person_role' | 'group_role'; holder: Holder } | null {
  const holders = participants(subject);
  const own = refsOf(person);
  const mine = holders.find((h) => own.has(h.ref));
  // A team role the person has only through the product's own team is the
  // team's: said so, it stays true when someone else of the team edits.
  const team = new Set(owningGroupIds.map((id) => `group:${id}`));
  if (mine && !team.has(mine.ref)) {
    return { reason: 'person_role', holder: mine };
  }
  const ours = holders.find((h) => team.has(h.ref));
  return ours ? { reason: 'group_role', holder: ours } : null;
}

export function evaluateConsent(input: {
  subject: ConsentSubject;
  person: GovernancePerson | null;
  /** The product's owning group and the groups above it; none for a proposal. */
  owningGroupIds: readonly string[];
  existing: ConsentAnswer | null;
  /** Put a rejected question to the owner once more. */
  askAgain?: boolean;
}): ConsentEvaluation {
  const { subject, existing } = input;
  const kind = consentKind(subject);
  const none = { basisRole: null, basisRef: null };
  if (kind === 'catalog_asset') {
    return { kind, status: 'not_required', reason: 'ungoverned', ...none };
  }
  if (existing && CONSENT_GIVEN.includes(existing.status)) {
    return { kind, ...existing } as ConsentEvaluation;
  }
  const basis = consentBasis(subject, input.person, input.owningGroupIds);
  if (basis) {
    return {
      kind,
      status: 'auto_approved',
      reason: basis.reason,
      basisRole: basis.holder.role,
      basisRef: basis.holder.ref,
    };
  }
  if (existing?.status === 'rejected' && !input.askAgain) {
    return { kind, ...existing } as ConsentEvaluation;
  }
  return { kind, status: 'pending', reason: 'awaiting_owner', ...none };
}

/** Owners and stewards answer for a table; a custodian keeps it running. */
export function mayDecideConsent(
  subject: ConsentSubject,
  person: GovernancePerson | null,
): boolean {
  const own = refsOf(person);
  return deciders(subject).some((ref) => own.has(ref));
}

/** Who is asked: owners, then stewards, each once. */
export function deciders(subject: ConsentSubject): string[] {
  return [
    ...new Set(
      participants(subject)
        .filter((h) => h.role === 'OWNER' || h.role === 'STEWARD')
        .map((h) => h.ref),
    ),
  ];
}
