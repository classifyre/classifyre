import {
  bumpSemver,
  causeDetail,
  computeProductHealth,
  evaluateCertificationGate,
  nextCertification,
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

  it('turns degraded when a required upstream table fails a rule, and says which', () => {
    const port = {
      id: 'p1',
      isRequiredForHealth: true,
      hasBlockedInput: false,
      hasUnavailableInput: false,
      hasFailingQuality: false,
      hasMissingSource: false,
    };
    const res = computeProductHealth({
      lifecycleStatus: 'active',
      ports: [
        {
          ...port,
          upstreamIssues: [
            {
              kind: 'upstream_quality',
              table: 'erp.public.orders',
              rule: 'Fresh within 24h',
              detail: '29 hours old',
            },
          ],
        },
        { ...port, id: 'p2' },
      ],
    });
    expect(res.healthStatus).toBe('degraded');
    expect(res.portStatuses.get('p1')).toBe('degraded');
    expect(res.portStatuses.get('p2')).toBe('ok');
    expect(res.healthSummary.causes).toEqual([
      {
        kind: 'upstream_quality',
        table: 'erp.public.orders',
        rule: 'Fresh within 24h',
        detail: '29 hours old',
      },
    ]);
    // A blocked port stays blocked: the worse state wins.
    expect(
      computeProductHealth({
        lifecycleStatus: 'active',
        ports: [
          {
            ...port,
            hasBlockedInput: true,
            upstreamIssues: [
              { kind: 'upstream_quality', table: 't', rule: 'r', detail: null },
            ],
          },
        ],
      }).healthStatus,
    ).toBe('blocked');
  });

  describe('certification that keeps itself honest', () => {
    const certified = {
      badge: 'certified',
      state: 'active' as string | null,
      reason: null as string | null,
      healthStatus: 'healthy',
    };

    it('is suspended while health is not healthy, and comes back by itself', () => {
      const suspended = nextCertification({
        ...certified,
        healthStatus: 'degraded',
        healthCause: 'Upstream erp.public.orders: Fresh within 24h',
      });
      expect(suspended).toEqual({
        state: 'suspended',
        reason:
          'Health is degraded: Upstream erp.public.orders: Fresh within 24h',
      });
      expect(
        nextCertification({ ...certified, state: 'suspended', reason: 'x' }),
      ).toEqual({ state: 'active', reason: null });
    });

    it('needs certifying again when an external port without known lineage is published', () => {
      expect(
        nextCertification({ ...certified, unknownLineagePorts: ['orders'] }),
      ).toEqual({
        state: 'recertify',
        reason:
          'Where orders is built is not known: a certified product needs lineage for its tables.',
      });
    });

    it('needs certifying again after a major version or a new ungoverned input', () => {
      expect(
        nextCertification({ ...certified, majorVersion: '2.0.0' }),
      ).toEqual({
        state: 'recertify',
        reason: 'Version 2.0.0 changed what readers get.',
      });
      expect(
        nextCertification({
          ...certified,
          newUngovernedInputs: ['raw.events'],
        }),
      ).toEqual({
        state: 'recertify',
        reason: 'It now reads raw.events, which nobody governs.',
      });
      // Healthy again does not clear it: a certifier has to.
      expect(
        nextCertification({
          ...certified,
          state: 'recertify',
          reason: 'Version 2.0.0 changed what readers get.',
        }),
      ).toBeNull();
    });

    it('leaves products that are not certified alone', () => {
      expect(
        nextCertification({
          badge: 'promoted',
          state: null,
          reason: null,
          healthStatus: 'blocked',
        }),
      ).toBeNull();
    });
  });

  it('certifies an external product only when its tables have known lineage', () => {
    const gate = (unknown: string[]) =>
      evaluateCertificationGate({
        ownerUserRef: 'user:a',
        description: 'x',
        healthStatus: 'healthy',
        ports: [{ portName: 'p', hasVerifiedLineage: true }],
        externalWithoutLineage: unknown,
      });
    expect(gate(['products.mart.orders'])).toMatchObject({ passed: false });
    expect(
      gate(['products.mart.orders']).checks.find(
        (c) => c.key === 'external_lineage',
      )?.message,
    ).toMatch(/products\.mart\.orders/);
    expect(gate([]).passed).toBe(true);
  });

  it('checks governed inputs when the workspace asks for them', () => {
    const gate = evaluateCertificationGate({
      ownerUserRef: 'user:a',
      description: 'x',
      healthStatus: 'healthy',
      ports: [{ portName: 'p', hasVerifiedLineage: true }],
      requireGovernedInputs: true,
      ungovernedInputs: ['raw.events'],
    });
    expect(gate.passed).toBe(false);
    expect(gate.checks.find((c) => c.key === 'governed_inputs')).toMatchObject({
      passed: false,
    });
    expect(
      evaluateCertificationGate({
        ownerUserRef: 'user:a',
        description: 'x',
        healthStatus: 'healthy',
        ports: [{ portName: 'p', hasVerifiedLineage: true }],
        ungovernedInputs: ['raw.events'],
      }).passed,
    ).toBe(true);
  });
});

describe('causeDetail', () => {
  it('drops the rule name the cause already names', () => {
    expect(
      causeDetail('2 (must be 0) — No negative stock', 'No negative stock'),
    ).toBe('2 (must be 0)');
    expect(causeDetail('email: 3 findings (must be 0)', 'PII')).toBe(
      'email: 3 findings (must be 0)',
    );
    expect(causeDetail(null, 'x')).toBeNull();
    expect(causeDetail('', 'x')).toBeNull();
  });

  describe('a quality rule that could not be measured', () => {
    const port = {
      id: 'p1',
      isRequiredForHealth: true,
      hasBlockedInput: false,
      hasUnavailableInput: false,
      hasFailingQuality: false,
      hasMissingSource: false,
    };
    const unknown = {
      kind: 'not_measured' as const,
      table: 'erp.public.orders',
      rule: 'Email filled',
      detail: null,
    };

    it('shows the product degraded and says why, without calling it failing', () => {
      const res = computeProductHealth({
        lifecycleStatus: 'active',
        ports: [{ ...port, upstreamIssues: [unknown] }],
      });
      expect(res.healthStatus).toBe('degraded');
      expect(res.portStatuses.get('p1')).toBe('degraded');
      expect(res.healthSummary).toMatchObject({
        failingQualityPorts: 0,
        measuredStatus: 'healthy',
        causes: [unknown],
      });
    });

    it('does not hide a real failure behind it', () => {
      const failure = {
        kind: 'upstream_quality' as const,
        table: 'erp.public.items',
        rule: 'No negative stock',
        detail: null,
      };
      const res = computeProductHealth({
        lifecycleStatus: 'active',
        ports: [{ ...port, upstreamIssues: [unknown, failure] }],
      });
      expect(res.healthSummary).toMatchObject({
        failingQualityPorts: 1,
        measuredStatus: 'degraded',
      });
      // What failed is told first.
      expect(res.healthSummary.causes).toEqual([failure, unknown]);
    });
  });
});
