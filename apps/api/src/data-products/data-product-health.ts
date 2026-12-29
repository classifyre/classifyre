export const DATA_PRODUCT_LIFECYCLE_STATUSES = [
  'proposed',
  'draft',
  'active',
  'deprecated',
  'retired',
] as const;
export type DataProductLifecycleStatus =
  (typeof DATA_PRODUCT_LIFECYCLE_STATUSES)[number];

export const DATA_PRODUCT_BADGES = ['none', 'promoted', 'certified'] as const;
export type DataProductBadge = (typeof DATA_PRODUCT_BADGES)[number];

export const DATA_PRODUCT_HEALTH_STATUSES = [
  'healthy',
  'degraded',
  'blocked',
  'unavailable',
  'retired',
] as const;
export type DataProductHealthStatus =
  (typeof DATA_PRODUCT_HEALTH_STATUSES)[number];

export const OUTPUT_PORT_RUNTIME_STATUSES = [
  'ok',
  'degraded',
  'blocked',
  'unavailable',
  'retired',
] as const;
export type OutputPortRuntimeStatus =
  (typeof OUTPUT_PORT_RUNTIME_STATUSES)[number];

export const HEALTH_CAUSE_KINDS = ['upstream_quality', 'not_measured'] as const;
export type HealthCauseKind = (typeof HEALTH_CAUSE_KINDS)[number];

/** Why a product is not healthy, said so a reader understands it. */
export interface HealthCause {
  /** The rule failed, or its latest run could not measure it. */
  kind: HealthCauseKind;
  /** The table, by its SQL name. */
  table: string;
  /** The rule's name. */
  rule: string;
  /** What it measured, when it says: "29 hours old". */
  detail: string | null;
}

/**
 * What a failing quality rule measured, for a cause that already names the
 * rule: its finding ends in `— <rule name>`, which would say it twice.
 */
export function causeDetail(
  matched: string | null | undefined,
  rule: string,
): string | null {
  const text = matched?.slice(0, 300).trim();
  if (!text) return null;
  const suffix = ` — ${rule}`;
  return text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;
}

export interface PortHealthInput {
  id: string;
  isRequiredForHealth: boolean;
  hasBlockedInput: boolean;
  hasUnavailableInput: boolean;
  hasFailingQuality: boolean;
  hasMissingSource: boolean;
  /**
   * Quality rules (freshness included) of the governed tables the port reads
   * that fail (design 2026-12-19) or could not be measured (DQ-0).
   */
  upstreamIssues?: readonly HealthCause[];
}

export interface ProductHealthSummary {
  totalPorts: number;
  healthyPorts: number;
  failingQualityPorts: number;
  blockedPorts: number;
  unavailablePorts: number;
  updatedAt: string;
  /**
   * The health by what was measured, leaving out rules that could not run.
   * Certification follows this one: a query that timed out is worth showing,
   * not worth suspending a certificate for.
   */
  measuredStatus: DataProductHealthStatus;
  /** What makes it degraded upstream, failures first, at most ten. */
  causes: HealthCause[];
}

/** A stored health summary, completed where older ones say less. */
export function parseHealthSummary(
  raw: unknown,
  fallbackPorts: number,
  /** The stored status, for summaries from before `measuredStatus`. */
  fallbackStatus: string,
): ProductHealthSummary {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    totalPorts:
      typeof obj.totalPorts === 'number' ? obj.totalPorts : fallbackPorts,
    healthyPorts:
      typeof obj.healthyPorts === 'number' ? obj.healthyPorts : fallbackPorts,
    failingQualityPorts:
      typeof obj.failingQualityPorts === 'number' ? obj.failingQualityPorts : 0,
    blockedPorts: typeof obj.blockedPorts === 'number' ? obj.blockedPorts : 0,
    unavailablePorts:
      typeof obj.unavailablePorts === 'number' ? obj.unavailablePorts : 0,
    updatedAt:
      typeof obj.updatedAt === 'string'
        ? obj.updatedAt
        : new Date().toISOString(),
    measuredStatus:
      DATA_PRODUCT_HEALTH_STATUSES.find((s) => s === obj.measuredStatus) ??
      DATA_PRODUCT_HEALTH_STATUSES.find((s) => s === fallbackStatus) ??
      'healthy',
    causes: Array.isArray(obj.causes)
      ? obj.causes.flatMap((c): HealthCause[] => {
          if (!c || typeof c !== 'object') return [];
          const v = c as Record<string, unknown>;
          const kind = HEALTH_CAUSE_KINDS.find((k) => k === v.kind);
          return kind &&
            typeof v.table === 'string' &&
            typeof v.rule === 'string'
            ? [
                {
                  kind,
                  table: v.table,
                  rule: v.rule,
                  detail: typeof v.detail === 'string' ? v.detail : null,
                },
              ]
            : [];
        })
      : [],
  };
}

const MAX_CAUSES = 10;

export interface ComputedProductHealth {
  healthStatus: DataProductHealthStatus;
  healthSummary: ProductHealthSummary;
  portStatuses: Map<string, OutputPortRuntimeStatus>;
}

/**
 * Deterministic Data Product health state machine (RFC-DP-001 §5.1).
 * Highest priority wins:
 *   1. lifecycleStatus = 'retired' -> 'retired'
 *   2. Any required port blocked -> 'blocked'
 *   3. Any required port unavailable/missing source -> 'unavailable'
 *   4. Any failing or unmeasured quality rule, optional port blocked/unavailable, or lifecycle 'deprecated' -> 'degraded'
 *   5. Otherwise -> 'healthy'
 */
export function computeProductHealth(input: {
  lifecycleStatus: string;
  ports: readonly PortHealthInput[];
  now?: Date;
}): ComputedProductHealth {
  const portStatuses = new Map<string, OutputPortRuntimeStatus>();
  let healthyPorts = 0;
  let failingQualityPorts = 0;
  let unmeasuredPorts = 0;
  let blockedPorts = 0;
  let unavailablePorts = 0;
  let requiredBlocked = false;
  let requiredUnavailable = false;
  let optionalIssue = false;

  const isRetired = input.lifecycleStatus === 'retired';
  const causes: HealthCause[] = [];
  const seen = new Set<string>();

  for (const port of input.ports) {
    let status: OutputPortRuntimeStatus = 'ok';
    if (isRetired) {
      status = 'retired';
    } else if (port.hasBlockedInput) {
      status = 'blocked';
      blockedPorts++;
      if (port.isRequiredForHealth) requiredBlocked = true;
      else optionalIssue = true;
    } else if (port.hasUnavailableInput || port.hasMissingSource) {
      status = 'unavailable';
      unavailablePorts++;
      if (port.isRequiredForHealth) requiredUnavailable = true;
      else optionalIssue = true;
    } else if (port.hasFailingQuality || port.upstreamIssues?.length) {
      status = 'degraded';
      const failing =
        port.hasFailingQuality ||
        port.upstreamIssues?.some((c) => c.kind === 'upstream_quality');
      if (failing) failingQualityPorts++;
      else unmeasuredPorts++;
      for (const cause of port.upstreamIssues ?? []) {
        const key = `${cause.kind}\u0000${cause.table}\u0000${cause.rule}`;
        if (!seen.has(key)) {
          seen.add(key);
          causes.push({ ...cause });
        }
      }
    } else {
      healthyPorts++;
    }
    portStatuses.set(port.id, status);
  }

  let measuredStatus: DataProductHealthStatus = 'healthy';
  if (isRetired) {
    measuredStatus = 'retired';
  } else if (requiredBlocked) {
    measuredStatus = 'blocked';
  } else if (requiredUnavailable) {
    measuredStatus = 'unavailable';
  } else if (
    failingQualityPorts > 0 ||
    optionalIssue ||
    input.lifecycleStatus === 'deprecated'
  ) {
    measuredStatus = 'degraded';
  }

  const healthStatus: DataProductHealthStatus =
    measuredStatus === 'healthy' && unmeasuredPorts > 0
      ? 'degraded'
      : measuredStatus;
  // Failures first: of ten causes, none should be an unknown hiding one.
  const ordered = HEALTH_CAUSE_KINDS.flatMap((kind) =>
    causes.filter((cause) => cause.kind === kind),
  );

  return {
    healthStatus,
    healthSummary: {
      totalPorts: input.ports.length,
      healthyPorts,
      failingQualityPorts,
      blockedPorts,
      unavailablePorts,
      updatedAt: (input.now ?? new Date()).toISOString(),
      measuredStatus,
      causes: ordered.slice(0, MAX_CAUSES),
    },
    portStatuses,
  };
}

export interface CertificationGateCheck {
  key:
    | 'owner'
    | 'description'
    | 'output_ports'
    | 'health'
    | 'lineage'
    | 'governed_inputs'
    | 'external_lineage';
  passed: boolean;
  message: string;
}

/**
 * Automated Certification Gate (RFC-DP-001 §5.2):
 *   1. Named Product Owner
 *   2. Non-empty Business Purpose (description)
 *   3. At least 1 Output Port exists
 *   4. healthStatus === 'healthy'
 *   5. All Output Ports have verified Input Port lineage
 */
export function evaluateCertificationGate(input: {
  ownerUserRef: string | null | undefined;
  description: string | null | undefined;
  healthStatus: string;
  ports: readonly { portName: string; hasVerifiedLineage: boolean }[];
  /** Workspace setting: certified products read governed tables only. */
  requireGovernedInputs?: boolean;
  /** Input tables nobody governs, by SQL name. */
  ungovernedInputs?: readonly string[];
  /**
   * External ports whose table's origin the lineage graph does not know:
   * usable, never certified (design 2026-12-19, external Data Products).
   */
  externalWithoutLineage?: readonly string[];
}): { passed: boolean; checks: CertificationGateCheck[] } {
  const checks: CertificationGateCheck[] = [
    {
      key: 'owner',
      passed: Boolean(input.ownerUserRef?.trim()),
      message: input.ownerUserRef?.trim()
        ? 'Product Owner is assigned.'
        : 'Assign a named Product Owner before certifying.',
    },
    {
      key: 'description',
      passed: Boolean(input.description?.trim()),
      message: input.description?.trim()
        ? 'Business purpose is documented.'
        : 'Add a non-empty business purpose description.',
    },
    {
      key: 'output_ports',
      passed: input.ports.length > 0,
      message:
        input.ports.length > 0
          ? `${input.ports.length} Output Port${input.ports.length === 1 ? '' : 's'} configured.`
          : 'Add at least one Output Port.',
    },
    {
      key: 'health',
      passed: input.healthStatus === 'healthy',
      message:
        input.healthStatus === 'healthy'
          ? 'All required Output Ports are healthy with zero blocking quality failures.'
          : `Product health is currently "${input.healthStatus}" — resolve blocked, unavailable, or failing ports first.`,
    },
    {
      key: 'lineage',
      passed:
        input.ports.length > 0 &&
        input.ports.every((p) => p.hasVerifiedLineage),
      message:
        input.ports.length > 0 && input.ports.every((p) => p.hasVerifiedLineage)
          ? 'Every Output Port has verified Input Port lineage.'
          : 'One or more Output Ports have unresolved or missing Input Port tables.',
    },
  ];
  if (input.externalWithoutLineage !== undefined) {
    const unknown = input.externalWithoutLineage;
    checks.push({
      key: 'external_lineage',
      passed: unknown.length === 0,
      message: unknown.length
        ? `Where the table of ${unknown.join(', ')} comes from is not known: scan its source with lineage, or add lineage with a custom source, before certifying.`
        : 'Where every shared table comes from is known from lineage.',
    });
  }
  if (input.requireGovernedInputs) {
    const ungoverned = input.ungovernedInputs ?? [];
    checks.push({
      key: 'governed_inputs',
      passed: ungoverned.length === 0,
      message: ungoverned.length
        ? `This workspace certifies products that read governed tables only. Nobody governs ${ungoverned.join(', ')}.`
        : 'Every input table is governed.',
    });
  }
  return { passed: checks.every((c) => c.passed), checks };
}

export const CERTIFICATION_STATES = [
  'active',
  'suspended',
  'recertify',
] as const;
export type CertificationState = (typeof CERTIFICATION_STATES)[number];

/**
 * Where a certified product's certification goes next (design 2026-12-19),
 * or null when it stays as it is:
 * - health that is not healthy suspends it; healthy again restores it;
 * - a major version, or a table nobody governs, needs a certifier again,
 *   which health alone never clears.
 */
export function nextCertification(input: {
  badge: string;
  state: string | null;
  reason: string | null;
  healthStatus: string;
  /** A short account of why health is not healthy. */
  healthCause?: string | null;
  /** Set when a major version was just published. */
  majorVersion?: string | null;
  /** Ungoverned tables the product reads since its last version. */
  newUngovernedInputs?: readonly string[];
  /** External ports just published whose table's origin nobody knows. */
  unknownLineagePorts?: readonly string[];
}): { state: CertificationState; reason: string | null } | null {
  if (input.badge !== 'certified') return null;
  if (input.majorVersion) {
    return {
      state: 'recertify',
      reason: `Version ${input.majorVersion} changed what readers get.`,
    };
  }
  if (input.newUngovernedInputs?.length) {
    return {
      state: 'recertify',
      reason: `It now reads ${input.newUngovernedInputs.join(', ')}, which nobody governs.`,
    };
  }
  if (input.unknownLineagePorts?.length) {
    return {
      state: 'recertify',
      reason: `Where ${input.unknownLineagePorts.join(', ')} ${input.unknownLineagePorts.length === 1 ? 'is' : 'are'} built is not known: a certified product needs lineage for its tables.`,
    };
  }
  if (input.state === 'recertify') return null;
  if (input.healthStatus !== 'healthy') {
    const reason = `Health is ${input.healthStatus}${input.healthCause ? `: ${input.healthCause}` : '.'}`;
    return input.state === 'suspended' && input.reason === reason
      ? null
      : { state: 'suspended', reason };
  }
  return input.state === 'active' ? null : { state: 'active', reason: null };
}

/** Compute next SemVer string (`major.minor.patch`). */
export function bumpSemver(
  current: string,
  bump: 'major' | 'minor' | 'patch',
): string {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(current.trim());
  const major = match ? Number(match[1]) : 1;
  const minor = match ? Number(match[2]) : 0;
  const patch = match ? Number(match[3]) : 0;
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}
