/**
 * When an incident opens by itself, which one a new failure joins, and when it
 * resolves itself. Pure: no database, no clock of its own.
 */

/** What an incident can affect. */
export const INCIDENT_SUBJECT_TYPES = [
  'source',
  'workflow',
  'data_product',
] as const;
export type IncidentSubjectType = (typeof INCIDENT_SUBJECT_TYPES)[number];

export const isIncidentSubjectType = (
  value: unknown,
): value is IncidentSubjectType =>
  INCIDENT_SUBJECT_TYPES.includes(value as IncidentSubjectType);

export interface SubjectRef {
  type: IncidentSubjectType;
  id: string;
}

export const subjectKey = (subject: SubjectRef): string =>
  `${subject.type}:${subject.id}`;

/** The object of a {@link subjectKey}. */
export const subjectOf = (key: string): SubjectRef => {
  const at = key.indexOf(':');
  return {
    type: key.slice(0, at) as IncidentSubjectType,
    id: key.slice(at + 1),
  };
};

/** What can go wrong with it. */
export const INCIDENT_SIGNAL_KINDS = [
  'scan_failed',
  'findings_spike',
  'workflow_failed',
  'data_product_health',
] as const;
export type IncidentSignalKind = (typeof INCIDENT_SIGNAL_KINDS)[number];

export type SignalSeverity = 'MEDIUM' | 'HIGH';

/** The platform itself, on incidents it opened and entries it wrote. */
export const INCIDENTS_ACTOR = 'system:incidents';

/** Domain events the rules read; every other one is passed over. */
export const INCIDENT_EVENTS: ReadonlySet<string> = new Set([
  'scan.failed',
  'scan.recovered',
  'findings.spike',
  'workflow.failed',
  'workflow.recovered',
  'data_product.health_changed',
]);

const MINUTE = 60_000;
/** The same thing going wrong elsewhere this soon after is one incident. */
export const SAME_SIGNAL_WINDOW_MS = 60 * MINUTE;
/** One that resolved itself this recently opens again. */
export const REOPEN_WINDOW_MS = 24 * 60 * MINUTE;
/** An open incident about something connected takes a failure in for so long. */
export const CONNECTED_WINDOW_MS = 7 * 24 * 60 * MINUTE;

// ─── Settings ───────────────────────────────────────────────────────────────

/** Settings → General → Automatic incidents. */
export interface IncidentRules {
  scanFailures: boolean;
  workflowFailures: boolean;
  dataProductHealth: boolean;
  findingsSpikes: boolean;
  /** Scans or scheduled runs that fail in a row before one opens. */
  failuresInARow: number;
}

export const DEFAULT_INCIDENT_RULES: Readonly<IncidentRules> = {
  scanFailures: true,
  workflowFailures: true,
  dataProductHealth: true,
  findingsSpikes: true,
  failuresInARow: 3,
};
export const MAX_FAILURES_IN_A_ROW = 20;

const RULE_OF: Readonly<
  Record<IncidentSignalKind, Exclude<keyof IncidentRules, 'failuresInARow'>>
> = {
  scan_failed: 'scanFailures',
  workflow_failed: 'workflowFailures',
  data_product_health: 'dataProductHealth',
  findings_spike: 'findingsSpikes',
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Stored or sent rules, completed from `base`. No global ValidationPipe. */
export function parseIncidentRules(
  value: unknown,
  base: IncidentRules = DEFAULT_INCIDENT_RULES,
): IncidentRules {
  const given = record(value);
  const flag = (key: Exclude<keyof IncidentRules, 'failuresInARow'>) => {
    const v = given[key];
    if (v === true || v === 'true') return true;
    if (v === false || v === 'false') return false;
    return base[key];
  };
  const failures = Math.trunc(Number(given.failuresInARow));
  return {
    scanFailures: flag('scanFailures'),
    workflowFailures: flag('workflowFailures'),
    dataProductHealth: flag('dataProductHealth'),
    findingsSpikes: flag('findingsSpikes'),
    failuresInARow:
      failures >= 1 && failures <= MAX_FAILURES_IN_A_ROW
        ? failures
        : base.failuresInARow,
  };
}

// ─── Reading an event ───────────────────────────────────────────────────────

/** What one event says about one object. Our own words and numbers only. */
export interface Observation {
  subject: SubjectRef;
  kind: IncidentSignalKind;
  state: 'failing' | 'recovered';
  at: Date;
  severity: SignalSeverity;
  /** Failures in a row; null for signals that open at once. */
  failures: number | null;
  /** For the page to word: `{ failures, reason, status, findings, usual }`. */
  details: Record<string, string | number>;
  /** The scan or page to look at. */
  path: string;
  /** The scan it happened in. */
  runnerId: string | null;
}

export interface IncidentEvent {
  type: string;
  occurredAt: Date;
  subjectId: string | null;
  data: Record<string, unknown>;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;
const count = (value: unknown): number | null => {
  const n = Math.round(Number(value));
  return value != null && Number.isFinite(n) && n >= 0 ? n : null;
};

/** Why a scan failed, when we know: never what the source answered. */
export const SCAN_FAILURE_REASONS = [
  'unreachable',
  'sign_in',
  'access_denied',
  'rate_limited',
  'timeout',
  'certificate',
] as const;
export type ScanFailureReason = (typeof SCAN_FAILURE_REASONS)[number];

const BROKEN_HEALTH = new Set(['degraded', 'blocked', 'unavailable']);

export function observe(event: IncidentEvent): Observation | null {
  const { data } = event;
  const at = event.occurredAt;
  switch (event.type) {
    case 'scan.failed':
    case 'scan.recovered': {
      const sourceId = text(data.sourceId);
      if (!sourceId) return null;
      const runnerId = text(data.runnerId) ?? event.subjectId;
      const failures = Math.max(count(data.consecutiveFailures) ?? 1, 1);
      const reason = SCAN_FAILURE_REASONS.find((r) => r === data.reason);
      const failing = event.type === 'scan.failed';
      return {
        subject: { type: 'source', id: sourceId },
        kind: 'scan_failed',
        state: failing ? 'failing' : 'recovered',
        at,
        severity: 'HIGH',
        failures: failing ? failures : null,
        details: failing ? { failures, ...(reason ? { reason } : {}) } : {},
        path: runnerId ? `/scans/${runnerId}` : `/sources/${sourceId}`,
        runnerId,
      };
    }
    case 'findings.spike': {
      const sourceId = text(data.sourceId) ?? event.subjectId;
      if (!sourceId) return null;
      const runnerId = text(data.runnerId);
      const findings = count(data.totalFindings);
      const usual = count(data.baseline);
      return {
        subject: { type: 'source', id: sourceId },
        kind: 'findings_spike',
        state: 'failing',
        at,
        severity: 'HIGH',
        failures: null,
        details: {
          ...(findings !== null ? { findings } : {}),
          ...(usual !== null ? { usual } : {}),
        },
        path: runnerId ? `/scans/${runnerId}` : `/sources/${sourceId}`,
        runnerId,
      };
    }
    case 'workflow.failed':
    case 'workflow.recovered': {
      if (!event.subjectId) return null;
      const failing = event.type === 'workflow.failed';
      const failures = Math.max(count(data.consecutiveFailures) ?? 1, 1);
      return {
        subject: { type: 'workflow', id: event.subjectId },
        kind: 'workflow_failed',
        state: failing ? 'failing' : 'recovered',
        at,
        severity: 'MEDIUM',
        failures: failing ? failures : null,
        details: failing ? { failures } : {},
        path: `/workflows/${event.subjectId}`,
        runnerId: null,
      };
    }
    case 'data_product.health_changed': {
      const id = event.subjectId ?? text(data.dataProductId);
      if (!id) return null;
      // Measured: a rule that could not run is worth showing, not an incident.
      const status = text(record(data.summary).measuredStatus);
      const over = status === 'healthy' || status === 'retired';
      if (!status || (!over && !BROKEN_HEALTH.has(status))) return null;
      // A deprecated product counts as degraded for being deprecated.
      if (!over && data.lifecycle !== undefined && data.lifecycle !== 'active')
        return null;
      return {
        subject: { type: 'data_product', id },
        kind: 'data_product_health',
        state: over ? 'recovered' : 'failing',
        at,
        severity: status === 'degraded' ? 'MEDIUM' : 'HIGH',
        failures: null,
        details: over ? {} : { status },
        path: `/data-products/${id}`,
        runnerId: null,
      };
    }
    default:
      return null;
  }
}

/** Whether this opens an incident when none is there to join. */
export function opens(observation: Observation, rules: IncidentRules): boolean {
  if (observation.state !== 'failing') return false;
  if (!rules[RULE_OF[observation.kind]]) return false;
  return (
    observation.failures === null ||
    observation.failures >= rules.failuresInARow
  );
}

// ─── Which incident ─────────────────────────────────────────────────────────

/** An incident a failure could belong to. */
export interface IncidentCandidate {
  id: string;
  open: boolean;
  /** Opened by the platform, not by a person. */
  automatic: boolean;
  /** Resolved by the platform: nobody decided it was over. */
  resolvedItself: boolean;
  createdAt: Date;
  closedAt: Date | null;
  subjects: SubjectRef[];
  signals: Array<{
    kind: IncidentSignalKind;
    firstSeenAt: Date;
    active: boolean;
    /** Why, when a scan said so. */
    reason?: string | null;
  }>;
}

/**
 * Where a failure that opens an incident goes: into the open one about the
 * same object, else back into one that resolved itself within a day, else into
 * the open one about something connected that is broken, else into one that started within the
 * hour with the same signal (a platform-wide outage). Two scans that fail for
 * known reasons that differ are two problems, whatever the time. Null: a new
 * one.
 */
export function pickIncident(
  observation: Observation,
  candidates: readonly IncidentCandidate[],
  connected: ReadonlySet<string>,
): { id: string; how: 'same' | 'reopen' | 'connected' | 'same_time' } | null {
  const at = observation.at.getTime();
  const key = subjectKey(observation.subject);
  // The newest first, wherever two would do.
  const newest = [...candidates].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const holds = (c: IncidentCandidate, keys: ReadonlySet<string>) =>
    c.subjects.some((s) => keys.has(subjectKey(s)));
  const own = new Set([key]);

  const same = newest.find((c) => c.open && holds(c, own));
  if (same) return { id: same.id, how: 'same' };

  const again = newest.find(
    (c) =>
      !c.open &&
      c.resolvedItself &&
      c.closedAt !== null &&
      at - c.closedAt.getTime() <= REOPEN_WINDOW_MS &&
      holds(c, own),
  );
  if (again) return { id: again.id, how: 'reopen' };

  // More findings break nothing that is built on the source, and nothing that
  // is broken explains them: a leak and a failed job stay two incidents.
  const breaks = (kind: IncidentSignalKind) => kind !== 'findings_spike';
  const related = newest.find((c) => {
    if (!c.open || !breaks(observation.kind) || !holds(c, connected))
      return false;
    const broken = c.signals.filter((s) => breaks(s.kind));
    if (broken.some((s) => s.active)) return true;
    return (
      (broken.length > 0 || c.signals.length === 0) &&
      at - c.createdAt.getTime() <= CONNECTED_WINDOW_MS
    );
  });
  if (related) return { id: related.id, how: 'connected' };

  const why = observation.details.reason;
  const alike = (s: IncidentCandidate['signals'][number]) =>
    s.kind === observation.kind && (!s.reason || !why || s.reason === why);
  // Counted from when the incident began, so a slow trickle never chains.
  const together = newest.find(
    (c) =>
      c.open &&
      c.automatic &&
      at - c.createdAt.getTime() <= SAME_SIGNAL_WINDOW_MS &&
      c.signals.some(alike),
  );
  return together ? { id: together.id, how: 'same_time' } : null;
}

// ─── Resolving itself ───────────────────────────────────────────────────────

/** Entries of these are the platform's own doing, not somebody working on it. */
const PLATFORM_ACTORS: ReadonlySet<string> = new Set([
  INCIDENTS_ACTOR,
  'inquiry-auto-pull',
  'case-leads',
  'case-cleanup',
]);

export const isPlatformActor = (actor: string | null | undefined): boolean =>
  Boolean(actor && PLATFORM_ACTORS.has(actor));

/** Whether an incident is over and nobody has to be asked about it. */
export function resolvesItself(incident: {
  status: string;
  automatic: boolean;
  assignee: string | null;
  /** Someone, a person or an agent, did something to it. */
  worked: boolean;
  signals: ReadonlyArray<{ active: boolean }>;
}): boolean {
  return (
    incident.automatic &&
    incident.status === 'OPEN' &&
    !incident.assignee?.trim() &&
    !incident.worked &&
    incident.signals.length > 0 &&
    incident.signals.every((s) => !s.active)
  );
}
