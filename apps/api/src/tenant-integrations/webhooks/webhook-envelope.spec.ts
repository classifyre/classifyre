import type { DomainEventRecord } from '../../events/domain-event-consumer';
import { buildEnvelope } from './webhook-envelope';

const event = (data: Record<string, unknown>): DomainEventRecord => ({
  id: 'e',
  type: 'scan.failed',
  occurredAt: new Date('2026-12-30T10:00:00Z'),
  actorRef: null,
  actorKind: 'system',
  channel: 'system',
  subjectType: 'scan',
  subjectId: 'r',
  subjectName: 'Finance',
  subjectPath: '/scans/r',
  data,
});

describe('buildEnvelope', () => {
  // What a system or someone's code answered may hold anything it read.
  it('leaves error output inside Classifyre', () => {
    const { data } = buildEnvelope(
      event({
        title: 'Finance scan failed',
        message: 'Open the scan to see what the source answered.',
        errorMessage: 'duplicate key (iban)=(AT61 1904 3002 3457 3201)',
        errorDetails: 'Traceback …',
        internalMessage: 'duplicate key (iban)=(AT61 1904 3002 3457 3201)',
        consecutiveFailures: 1,
      }),
      { id: 'w', slug: 'w', name: 'W' },
      null,
      null,
    );
    expect(data).toEqual({
      title: 'Finance scan failed',
      message: 'Open the scan to see what the source answered.',
      consecutiveFailures: 1,
    });
  });

  it('says an agent did it, though it works with the rights of a person', () => {
    const { actor } = buildEnvelope(
      {
        ...event({}),
        actorRef: 'user:u@agent:a',
        actorKind: 'person',
        channel: 'agent',
      },
      { id: 'w', slug: 'w', name: 'W' },
      'Night watch',
      null,
    );
    expect(actor).toEqual({
      kind: 'agent',
      id: 'user:u@agent:a',
      name: 'Night watch',
    });
  });
});
