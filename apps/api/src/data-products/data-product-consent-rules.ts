import type { DatasetColumn } from '../data-query/dataset-floor';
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
  | 'existing_use'
  // Asked again (design 2026-12-19): only these three, never for a filter,
  // a join, a description or a quality rule.
  | 'new_columns'
  | 'owning_group_changed'
  | 'expired';

/** Why an approval no longer covers the product as it is about to be. */
export type ConsentChangeReason = 'new_columns' | 'owning_group_changed';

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
  /** The columns the owner agreed to, lower case; null: not tracked (before 2026-12-19). */
  approvedColumns?: readonly string[] | null;
  /** The owning group the owner agreed to; null: not tracked. */
  approvedOwningGroupId?: string | null;
  /** When the approval ends; null: it does not. */
  expiresAt?: Date | null;
}

export interface ConsentEvaluation {
  kind: ConsentInputKind;
  status: ConsentStatus;
  reason: ConsentReason;
  basisRole: ConsentBasisRole | null;
  basisRef: string | null;
  /**
   * Set when an owner's approval stands for what is live, but not for the
   * change: what the owner is asked about. The approval keeps serving the
   * live version meanwhile.
   */
  change?: { reason: ConsentChangeReason; columns: string[] };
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
  /**
   * The columns of this table the product returns, lower case (`columnsUsed`);
   * null for a whole row; undefined when not known (no SQL at hand).
   */
  columns?: readonly string[] | null;
  /** The product's owning group as it is about to be. */
  owningGroupId?: string | null;
  now?: Date;
}): ConsentEvaluation {
  const { subject, existing } = input;
  const kind = consentKind(subject);
  const none = { basisRole: null, basisRef: null };
  if (kind === 'catalog_asset') {
    return { kind, status: 'not_required', reason: 'ungoverned', ...none };
  }
  const expired =
    existing?.status === 'approved' &&
    Boolean(existing.expiresAt) &&
    existing.expiresAt!.getTime() <= (input.now ?? new Date()).getTime();
  if (existing && CONSENT_GIVEN.includes(existing.status) && !expired) {
    const kept = {
      kind,
      status: existing.status,
      reason: existing.reason,
      basisRole: existing.basisRole,
      basisRef: existing.basisRef,
    } as ConsentEvaluation;
    // An automatic approval holds for the team it was given to as well: a
    // move asks again unless the new team answers for the table itself.
    const change = consentChange(existing, input);
    if (!change) return kept;
    // The team may answer for the table by now: no question then.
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
    return { kind, status: 'pending', reason: change.reason, ...none, change };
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
    return {
      kind,
      status: existing.status,
      reason: existing.reason,
      basisRole: existing.basisRole,
      basisRef: existing.basisRef,
    } as ConsentEvaluation;
  }
  return {
    kind,
    status: 'pending',
    reason: expired ? 'expired' : 'awaiting_owner',
    ...none,
  };
}

/**
 * What an owner's approval does not cover of the product as it is about to
 * be: another owning group, or columns of the table it was not given for.
 * Approvals from before columns were tracked are not second-guessed.
 */
export function consentChange(
  existing: ConsentAnswer,
  input: {
    columns?: readonly string[] | null;
    owningGroupId?: string | null;
  },
): { reason: ConsentChangeReason; columns: string[] } | null {
  const approved = existing.approvedColumns;
  const columns =
    input.columns === undefined
      ? [...(approved ?? [])]
      : [...new Set((input.columns ?? []).map((c) => c.toLowerCase()))].sort();
  if (
    existing.approvedOwningGroupId &&
    input.owningGroupId !== undefined &&
    input.owningGroupId !== existing.approvedOwningGroupId
  ) {
    return { reason: 'owning_group_changed', columns };
  }
  if (!approved || input.columns === undefined) return null;
  if (input.columns === null) {
    return { reason: 'new_columns', columns };
  }
  const given = new Set(approved.map((c) => c.toLowerCase()));
  return columns.some((c) => !given.has(c))
    ? { reason: 'new_columns', columns }
    : null;
}

/**
 * Per input, the columns of it the output returns (lower case, sorted); null
 * when an output column cannot be traced, so it may carry any of them. Columns
 * only joined or filtered on are not returned, so they are not counted.
 */
export function columnsUsed(
  columns: readonly DatasetColumn[],
  inputIds: readonly string[],
): Map<string, string[] | null> {
  const untraced = columns.some((column) => !column.traced);
  const out = new Map<string, string[] | null>();
  for (const id of inputIds) {
    if (untraced) {
      out.set(id, null);
      continue;
    }
    const names = new Set<string>();
    for (const column of columns) {
      for (const upstream of column.upstreams) {
        if (upstream.assetId === id) names.add(upstream.column.toLowerCase());
      }
    }
    out.set(id, [...names].sort());
  }
  return out;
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

/** Classifications an agent never approves in clear. */
const AGENT_GUARDED = new Set(['personal', 'sensitive', 'secret']);
/** The latest an agent's approval may end. */
const AGENT_MAX_DAYS = 365;

/**
 * Why an agent may not approve this on its own, or null when it may (design
 * 2026-12-19, approve by exception). Checked in code from the request's own
 * usage, never from what the product's text says: the purpose is written by
 * the team asking, so it is read as data only. Anything else goes to a
 * person.
 */
export function agentApprovalProblem(input: {
  purpose: string;
  columns: readonly { name: string; access: string }[] | null;
  rows: string | null;
  /** The table's columns (lower case) and their classification. */
  classified: ReadonlyMap<string, string>;
  expiresAt: Date | null;
}): string | null {
  if (input.purpose.trim().length < 10) {
    return 'The Data Product states no purpose.';
  }
  if (!input.columns) {
    return 'It returns whole rows, so its columns cannot be checked.';
  }
  const open = input.columns.filter((column) => {
    const level = input.classified.get(column.name.toLowerCase());
    return column.access === 'clear' && level && AGENT_GUARDED.has(level);
  });
  if (open.length) {
    return `It returns ${open
      .map((c) => `${c.name} (${input.classified.get(c.name.toLowerCase())})`)
      .join(', ')} in clear.`;
  }
  if (input.rows === 'none') {
    return 'Its owning group reads no rows of the table.';
  }
  const days = input.expiresAt
    ? (input.expiresAt.getTime() - Date.now()) / 86_400_000
    : Infinity;
  if (days > AGENT_MAX_DAYS) {
    return `An agent's approval has to end within ${AGENT_MAX_DAYS} days.`;
  }
  return null;
}
