import {
  bumpSemver,
  computeProductHealth,
  evaluateCertificationGate,
} from './data-product-health';

describe('Data Product Health Rollup & Certification Gate', () => {
  it('marks retired lifecycle highest priority regardless of ports', () => {
    const res = computeProductHealth({
      lifecycleStatus: 'retired',
      ports: [
        {
          id: 'p1',
          isRequiredForHealth: true,
          hasBlockedInput: true,
          hasUnavailableInput: false,
          hasFailingQuality: false,
          hasMissingSource: false,
        },
      ],
    });
    expect(res.healthStatus).toBe('retired');
    expect(res.portStatuses.get('p1')).toBe('retired');
  });

  it('transitions to blocked when a required port is blocked, degraded when optional port is blocked', () => {
    const required = computeProductHealth({
      lifecycleStatus: 'active',
      ports: [
        {
          id: 'p1',
          isRequiredForHealth: true,
          hasBlockedInput: true,
          hasUnavailableInput: false,
          hasFailingQuality: false,
          hasMissingSource: false,
        },
      ],
    });
    expect(required.healthStatus).toBe('blocked');
    expect(required.healthSummary.blockedPorts).toBe(1);

    const optional = computeProductHealth({
      lifecycleStatus: 'active',
      ports: [
        {
          id: 'p1',
          isRequiredForHealth: true,
          hasBlockedInput: false,
          hasUnavailableInput: false,
          hasFailingQuality: false,
          hasMissingSource: false,
        },
        {
          id: 'p2',
          isRequiredForHealth: false,
          hasBlockedInput: true,
          hasUnavailableInput: false,
          hasFailingQuality: false,
          hasMissingSource: false,
        },
      ],
    });
    expect(optional.healthStatus).toBe('degraded');
    expect(optional.healthSummary.healthyPorts).toBe(1);
    expect(optional.healthSummary.blockedPorts).toBe(1);
  });

  it('transitions to unavailable when owning group loses access, degraded on ODCS quality failure', () => {
    const unavail = computeProductHealth({
      lifecycleStatus: 'active',
      ports: [
        {
          id: 'p1',
          isRequiredForHealth: true,
          hasBlockedInput: false,
          hasUnavailableInput: true,
          hasFailingQuality: false,
          hasMissingSource: false,
        },
      ],
    });
    expect(unavail.healthStatus).toBe('unavailable');

    const degraded = computeProductHealth({
      lifecycleStatus: 'active',
      ports: [
        {
          id: 'p1',
          isRequiredForHealth: true,
          hasBlockedInput: false,
          hasUnavailableInput: false,
          hasFailingQuality: true,
          hasMissingSource: false,
        },
      ],
    });
    expect(degraded.healthStatus).toBe('degraded');
    expect(degraded.healthSummary.failingQualityPorts).toBe(1);
  });

  it('evaluates all 5 Certification Gate checks strictly', () => {
    const fail = evaluateCertificationGate({
      ownerUserRef: 'user:anna',
      description: '   ',
      healthStatus: 'blocked',
      ports: [],
    });
    expect(fail.passed).toBe(false);
    expect(fail.checks.filter((c) => !c.passed).map((c) => c.key)).toEqual([
      'description',
      'output_ports',
      'health',
      'lineage',
    ]);

    const pass = evaluateCertificationGate({
      ownerUserRef: 'user:anna',
      description: 'Consolidated EU commercial reporting.',
      healthStatus: 'healthy',
      ports: [{ portName: 'orders', hasVerifiedLineage: true }],
    });
    expect(pass.passed).toBe(true);
    expect(pass.checks.every((c) => c.passed)).toBe(true);
  });

  it('bumps SemVer cleanly', () => {
    expect(bumpSemver('1.2.3', 'patch')).toBe('1.2.4');
    expect(bumpSemver('1.2.3', 'minor')).toBe('1.3.0');
    expect(bumpSemver('1.2.3', 'major')).toBe('2.0.0');
  });
});
