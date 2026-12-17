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

export interface PortHealthInput {
  id: string;
  isRequiredForHealth: boolean;
  hasBlockedInput: boolean;
  hasUnavailableInput: boolean;
  hasFailingQuality: boolean;
  hasMissingSource: boolean;
}

export interface ProductHealthSummary {
  totalPorts: number;
  healthyPorts: number;
  failingQualityPorts: number;
  blockedPorts: number;
  unavailablePorts: number;
  updatedAt: string;
}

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
 *   4. Any failing ODCS quality rule, optional port blocked/unavailable, or lifecycle 'deprecated' -> 'degraded'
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
  let blockedPorts = 0;
  let unavailablePorts = 0;
  let requiredBlocked = false;
  let requiredUnavailable = false;
  let optionalIssue = false;

  const isRetired = input.lifecycleStatus === 'retired';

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
    } else if (port.hasFailingQuality) {
      status = 'degraded';
      failingQualityPorts++;
    } else {
      healthyPorts++;
    }
    portStatuses.set(port.id, status);
  }

  let healthStatus: DataProductHealthStatus = 'healthy';
  if (isRetired) {
    healthStatus = 'retired';
  } else if (requiredBlocked) {
    healthStatus = 'blocked';
  } else if (requiredUnavailable) {
    healthStatus = 'unavailable';
  } else if (
    failingQualityPorts > 0 ||
    optionalIssue ||
    input.lifecycleStatus === 'deprecated'
  ) {
    healthStatus = 'degraded';
  }

  return {
    healthStatus,
    healthSummary: {
      totalPorts: input.ports.length,
      healthyPorts,
      failingQualityPorts,
      blockedPorts,
      unavailablePorts,
      updatedAt: (input.now ?? new Date()).toISOString(),
    },
    portStatuses,
  };
}

export interface CertificationGateCheck {
  key: 'owner' | 'description' | 'output_ports' | 'health' | 'lineage';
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
  return { passed: checks.every((c) => c.passed), checks };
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
