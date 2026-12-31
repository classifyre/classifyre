import type { IncidentEvent } from './incident-rules';
import { DEFAULT_INCIDENT_RULES, INCIDENTS_ACTOR } from './incident-rules';
import { IncidentsService } from './incidents.service';

const NOW = new Date('2026-12-29T12:00:00Z');

const scanFailed = (failures: number): IncidentEvent => ({
  type: 'scan.failed',
  occurredAt: NOW,
  subjectId: 'r1',
  data: { sourceId: 's1', runnerId: 'r1', consecutiveFailures: failures },
});
const scanRecovered: IncidentEvent = {
  type: 'scan.recovered',
  occurredAt: NOW,
  subjectId: 'r2',
  data: { sourceId: 's1' },
};

function setup(
  over: {
    lastSignal?: unknown;
    holding?: unknown[];
    candidates?: unknown[];
    recovering?: unknown[];
    incident?: Record<string, unknown>;
    wrongNow?: unknown;
    known?: boolean;
  } = {},
) {
  const incident = {
    title: 'Shop DB: scans fail',
    severity: 'HIGH',
    status: 'OPEN',
    assignee: null,
    createdBy: INCIDENTS_ACTOR,
    subjects: [
      {
        subjectType: 'source',
        subjectId: 's1',
        signals: [{ recoveredAt: NOW }],
      },
    ],
    activities: [{ actor: INCIDENTS_ACTOR }],
    ...over.incident,
  };
  const prisma = {
    $transaction: jest.fn((run: (tx: unknown) => unknown): unknown =>
      run(prisma),
    ),
    case: {
      findMany: jest.fn().mockResolvedValue(over.candidates ?? []),
      findUnique: jest.fn().mockResolvedValue(incident),
      create: jest.fn().mockResolvedValue({ id: 'new' }),
    },
    caseSubject: {
      findMany: jest.fn().mockResolvedValue(over.holding ?? []),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'cs1' }),
    },
    caseSignal: {
      // The latest of the object first, then what lasts on the incident.
      findFirst: jest
        .fn()
        .mockResolvedValueOnce(over.lastSignal ?? null)
        .mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue(over.recovering ?? []),
      create: jest.fn(),
      update: jest.fn(),
    },
    finding: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const cases = {
    close: jest.fn(),
    reopen: jest.fn(),
    attachFindings: jest.fn(),
  };
  const info = { type: 'source', id: 's1', name: 'Shop DB', sourceType: 'X' };
  const subjects = {
    describe: jest
      .fn()
      .mockResolvedValue(
        new Map(over.known === false ? [] : [['source:s1', info]]),
      ),
    failingSince: jest.fn((seen: { at: Date }) => Promise.resolve(seen.at)),
    wrongNow: jest
      .fn()
      .mockResolvedValue('wrongNow' in over ? over.wrongNow : {}),
    touch: jest.fn(),
    tellBoards: jest.fn(),
  };
  const notifications = { notify: jest.fn() };
  const events = { record: jest.fn() };
  const service = new IncidentsService(
    prisma as never,
    cases as never,
    subjects as never,
    { connected: jest.fn().mockResolvedValue(new Set()) } as never,
    { record: jest.fn() } as never,
    {
      getSettings: jest
        .fn()
        .mockResolvedValue({ incidentRules: DEFAULT_INCIDENT_RULES }),
    } as never,
    { t: jest.fn((key: string) => Promise.resolve(key)) } as never,
    { responsibleFor: jest.fn().mockResolvedValue([]) } as never,
    notifications as never,
    events as never,
  );
  return { service, prisma, cases, notifications, events };
}

describe('IncidentsService', () => {
  it('opens one on the third failure, about the source', async () => {
    const early = setup();
    await early.service.handle(scanFailed(2));
    expect(early.prisma.case.create).not.toHaveBeenCalled();

    const { service, prisma, notifications } = setup();
    await service.handle(scanFailed(3));
    expect(prisma.case.create).toHaveBeenCalledTimes(1);
    expect(prisma.caseSubject.create.mock.calls[0][0].data).toMatchObject({
      caseId: 'new',
      subjectType: 'source',
      subjectId: 's1',
      name: 'Shop DB',
    });
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'case.opened',
        actionUrl: '/incidents/new',
      }),
    );
  });

  it('counts a repeat on the incident that has it, from the first one', async () => {
    const { service, prisma } = setup({
      holding: [{ id: 'cs1', caseId: 'c1', investigation: {} }],
    });
    await service.handle(scanFailed(1));
    expect(prisma.case.create).not.toHaveBeenCalled();
    expect(prisma.caseSignal.create.mock.calls[0][0].data).toMatchObject({
      subjectId: 'cs1',
      kind: 'scan_failed',
      occurrences: 1,
    });
  });

  const signal = (status: string, lastSeenAt: Date) => ({
    lastSeenAt,
    recoveredAt: null,
    subject: { investigation: { status } },
  });

  it.each([
    ['delivered again', { lastSignal: signal('OPEN', NOW) }],
    [
      'resolved by a person while it still failed',
      { lastSignal: signal('CLOSED', new Date(0)) },
    ],
    ['repaired while it waited', { wrongNow: null }],
    ['about a deleted or hidden source', { known: false }],
  ])('opens nothing for one %s', async (_why, state) => {
    const { service, prisma } = setup(state);
    await service.handle(scanFailed(4));
    expect(prisma.case.create).not.toHaveBeenCalled();
    expect(prisma.caseSignal.create).not.toHaveBeenCalled();
  });

  const recovering = [
    {
      id: 'sig1',
      subject: {
        name: 'Shop DB',
        caseId: 'c1',
        investigation: { status: 'OPEN' },
      },
    },
  ];

  it('resolves an untouched incident once everything works', async () => {
    const { service, prisma, cases } = setup({ recovering });
    await service.handle(scanRecovered);
    expect(prisma.caseSignal.update).toHaveBeenCalledWith({
      where: { id: 'sig1' },
      data: { recoveredAt: NOW },
    });
    expect(cases.close).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ closedBy: INCIDENTS_ACTOR }),
    );
  });

  it.each([
    ['assigned to someone', { assignee: 'Hannah' }],
    [
      'worked on',
      { activities: [{ actor: INCIDENTS_ACTOR }, { actor: 'user:1' }] },
    ],
    ['changed by nobody known', { activities: [{ actor: null }] }],
  ])('leaves one open that is %s, and says so', async (_why, incident) => {
    const { service, cases, notifications } = setup({ recovering, incident });
    await service.handle(scanRecovered);
    expect(cases.close).not.toHaveBeenCalled();
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'case.recovered' }),
    );
  });

  it('tells webhooks how bad it is and what it affects', async () => {
    const { service, events } = setup({
      recovering,
      incident: {
        subjects: [
          {
            subjectType: 'source',
            subjectId: 's1',
            name: 'Shop DB',
            signals: [{ recoveredAt: NOW }],
          },
        ],
      },
    });
    await service.handle(scanRecovered);
    expect(events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'case.closed',
        subject: { id: 'c1', name: 'Shop DB: scans fail' },
        data: {
          automatic: true,
          severity: 'HIGH',
          affected: [{ type: 'source', id: 's1', name: 'Shop DB' }],
        },
      }),
    );
  });
});
