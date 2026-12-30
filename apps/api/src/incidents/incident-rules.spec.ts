import {
  DEFAULT_INCIDENT_RULES,
  observe,
  opens,
  parseIncidentRules,
  pickIncident,
  resolvesItself,
  type IncidentCandidate,
  type Observation,
} from './incident-rules';

const NOW = new Date('2026-12-29T12:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const seen = (
  type: string,
  data: Record<string, unknown> = {},
  subjectId: string | null = null,
) => observe({ type, occurredAt: NOW, subjectId, data });

const scanFailed = (failures: number, extra: Record<string, unknown> = {}) =>
  seen(
    'scan.failed',
    {
      sourceId: 's1',
      runnerId: 'r1',
      consecutiveFailures: failures,
      ...extra,
    },
    'r1',
  )!;

const health = (measuredStatus: string, extra: Record<string, unknown> = {}) =>
  seen(
    'data_product.health_changed',
    { lifecycle: 'active', summary: { measuredStatus }, ...extra },
    'p1',
  );

describe('reading events', () => {
  it('is about the source, not the scan', () => {
    expect(scanFailed(2)).toMatchObject({
      subject: { type: 'source', id: 's1' },
      kind: 'scan_failed',
      state: 'failing',
      failures: 2,
      path: '/scans/r1',
    });
    expect(seen('scan.recovered', { sourceId: 's1' }, 'r2')).toMatchObject({
      kind: 'scan_failed',
      state: 'recovered',
    });
  });

  it('never keeps what the source answered', () => {
    const secret = 'password=hunter2 for anna@example.com';
    const signal = scanFailed(3, {
      errorMessage: secret,
      message: secret,
      title: secret,
      reason: secret,
    });
    expect(JSON.stringify(signal)).not.toContain('hunter2');
    expect(scanFailed(3, { reason: 'sign_in' }).details).toEqual({
      failures: 3,
      reason: 'sign_in',
    });
    const run = seen(
      'workflow.failed',
      { consecutiveFailures: 3, message: secret, error: { message: secret } },
      'w1',
    );
    expect(JSON.stringify(run)).not.toContain('hunter2');
  });

  it('follows measured health, and only of active products', () => {
    expect(health('degraded')).toMatchObject({
      state: 'failing',
      severity: 'MEDIUM',
    });
    expect(health('blocked')).toMatchObject({ severity: 'HIGH' });
    expect(health('healthy')).toMatchObject({ state: 'recovered' });
    expect(health('retired')).toMatchObject({ state: 'recovered' });
    expect(health('degraded', { lifecycle: 'deprecated' })).toBeNull();
    // Shown as degraded, but nothing was measured to be wrong.
    expect(health('healthy', { to: 'degraded' })).toMatchObject({
      state: 'recovered',
    });
  });

  it('passes over everything else', () => {
    expect(seen('scan.completed', { sourceId: 's1' }, 'r1')).toBeNull();
    expect(seen('scan.failed', {}, 'r1')).toBeNull();
    expect(seen('data_product.health_changed', {}, 'p1')).toBeNull();
  });
});

describe('opening', () => {
  const rules = DEFAULT_INCIDENT_RULES;

  it('waits for failures in a row', () => {
    expect(opens(scanFailed(2), rules)).toBe(false);
    expect(opens(scanFailed(3), rules)).toBe(true);
    expect(opens(scanFailed(4), rules)).toBe(true);
    expect(opens(scanFailed(1), { ...rules, failuresInARow: 1 })).toBe(true);
  });

  it('opens for health and spikes at once', () => {
    expect(opens(health('degraded')!, rules)).toBe(true);
    const spike = seen('findings.spike', { sourceId: 's1' })!;
    expect(opens(spike, rules)).toBe(true);
    expect(opens(spike, { ...rules, findingsSpikes: false })).toBe(false);
  });

  it('never opens for a recovery or a signal switched off', () => {
    expect(opens(health('healthy')!, rules)).toBe(false);
    expect(opens(scanFailed(9), { ...rules, scanFailures: false })).toBe(false);
  });

  it('completes stored rules and drops junk', () => {
    expect(parseIncidentRules(null)).toEqual(rules);
    expect(
      parseIncidentRules({ scanFailures: 'false', failuresInARow: '5' }),
    ).toEqual({ ...rules, scanFailures: false, failuresInARow: 5 });
    expect(parseIncidentRules({ failuresInARow: 0 }).failuresInARow).toBe(3);
    expect(parseIncidentRules({ failuresInARow: 999 }).failuresInARow).toBe(3);
  });
});

describe('choosing the incident', () => {
  const incident = (
    id: string,
    over: Partial<IncidentCandidate> = {},
  ): IncidentCandidate => ({
    id,
    open: true,
    automatic: true,
    resolvedItself: false,
    createdAt: ago(300),
    closedAt: null,
    subjects: [{ type: 'source', id: 'other' }],
    signals: [{ kind: 'scan_failed', firstSeenAt: ago(300), active: true }],
    ...over,
  });
  const none = new Set<string>();
  const pick = (
    candidates: IncidentCandidate[],
    connected: Set<string> = none,
    observation: Observation = scanFailed(3),
  ) => pickIncident(observation, candidates, connected);

  it('keeps one incident per object', () => {
    const mine = incident('mine', { subjects: [{ type: 'source', id: 's1' }] });
    expect(pick([incident('new', { createdAt: ago(1) }), mine])).toEqual({
      id: 'mine',
      how: 'same',
    });
  });

  it('opens one again that resolved itself within a day', () => {
    const over = (closed: number, resolvedItself = true) =>
      incident('back', {
        open: false,
        resolvedItself,
        closedAt: ago(closed),
        subjects: [{ type: 'source', id: 's1' }],
      });
    expect(pick([over(60)])).toEqual({ id: 'back', how: 'reopen' });
    expect(pick([over(25 * 60)])).toBeNull();
    // A person said it was over.
    expect(pick([over(60, false)])).toBeNull();
  });

  it('joins what is connected, unless that is long over', () => {
    const connected = new Set(['source:other']);
    expect(pick([incident('up')], connected)?.how).toBe('connected');
    const stale = incident('up', {
      createdAt: ago(8 * 24 * 60),
      signals: [{ kind: 'scan_failed', firstSeenAt: ago(9e4), active: false }],
    });
    expect(pick([stale], connected)).toBeNull();
  });

  it('takes the same signal within the hour as one outage', () => {
    expect(pick([incident('now', { createdAt: ago(59) })])).toEqual({
      id: 'now',
      how: 'same_time',
    });
    expect(pick([incident('now', { createdAt: ago(61) })])).toBeNull();
    // Somebody's own incident is about what they put in it.
    expect(
      pick([incident('now', { createdAt: ago(5), automatic: false })]),
    ).toBeNull();
    expect(
      pick([incident('now', { createdAt: ago(5) })], none, health('blocked')!),
    ).toBeNull();
  });
});

describe('two sources within the hour', () => {
  const failing = (reason: string | null) =>
    pickIncident(
      scanFailed(3, reason ? { reason } : {}),
      [
        {
          id: 'now',
          open: true,
          automatic: true,
          resolvedItself: false,
          createdAt: ago(5),
          closedAt: null,
          subjects: [{ type: 'source', id: 'other' }],
          signals: [
            {
              kind: 'scan_failed',
              firstSeenAt: ago(9),
              active: true,
              reason: 'unreachable',
            },
          ],
        },
      ],
      new Set(),
    );

  it('are one outage, unless both say why and differ', () => {
    expect(failing('unreachable')?.how).toBe('same_time');
    expect(failing(null)?.how).toBe('same_time');
    expect(failing('sign_in')).toBeNull();
  });
});

describe('a sudden rise in findings', () => {
  const connected = new Set(['source:shop']);
  const incident = (kind: 'findings_spike' | 'scan_failed') => [
    {
      id: 'now',
      open: true,
      automatic: true,
      resolvedItself: false,
      createdAt: ago(5),
      closedAt: null,
      subjects: [{ type: 'source' as const, id: 'shop' }],
      signals: [{ kind, firstSeenAt: ago(9), active: true }],
    },
  ];
  const workflowFailed = observe({
    type: 'workflow.failed',
    occurredAt: ago(0),
    subjectId: 'wf',
    data: { workflowId: 'wf', consecutiveFailures: 3 },
  })!;
  const spike = observe({
    type: 'findings.spike',
    occurredAt: ago(0),
    subjectId: 'crm',
    data: { sourceId: 'crm', totalFindings: 300, baseline: 10 },
  })!;

  it('breaks nothing that is built on the source, and nothing broken explains it', () => {
    expect(
      pickIncident(workflowFailed, incident('scan_failed'), connected)?.how,
    ).toBe('connected');
    expect(
      pickIncident(workflowFailed, incident('findings_spike'), connected),
    ).toBeNull();
    expect(pickIncident(spike, incident('scan_failed'), connected)).toBeNull();
  });
});

describe('resolving itself', () => {
  const over = {
    status: 'OPEN',
    automatic: true,
    assignee: null,
    worked: false,
    signals: [{ active: false }],
  };

  it('does, when everything recovered and nobody touched it', () => {
    expect(resolvesItself(over)).toBe(true);
  });

  it.each([
    [
      'something still fails',
      { signals: [{ active: false }, { active: true }] },
    ],
    ['someone is assigned', { assignee: 'Hannah' }],
    ['someone worked on it', { worked: true }],
    ['someone is on it', { status: 'IN_PROGRESS' }],
    ['a person opened it', { automatic: false }],
    ['nothing was ever wrong', { signals: [] }],
  ])('does not, when %s', (_why, change) => {
    expect(resolvesItself({ ...over, ...change })).toBe(false);
  });
});
