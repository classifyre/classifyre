import { DOMAIN_EVENTS } from '../../../events/domain-event-catalog';
import { buildEnvelope } from '../webhook-envelope';
import {
  chatMessageOf,
  dataFacts,
  isFactKey,
  MAX_FACTS,
  toneOf,
} from './chat-message';
import { CHAT_TEXT, eventTitle } from './chat-text';
import { envelope } from './destination.fixtures';

describe('chatMessageOf', () => {
  it('reads a notification event: its title, message and severity', () => {
    const message = chatMessageOf(envelope());
    expect(message).toMatchObject({
      title: 'Scan failed: Finance share',
      summary: 'Connection refused by the server.',
      eventType: 'scan.failed',
      tone: 'critical',
      link: 'https://classifyre.example.com/finance/sources/src-1',
      workspace: 'Finance',
      occurredAt: '2026-12-09T14:03:27.512Z',
      test: false,
    });
    expect(message.facts).toEqual([
      { label: 'Workspace', value: 'Finance' },
      { label: 'Priority', value: 'High' },
    ]);
  });

  it('names an event without a title by its type and subject', () => {
    const message = chatMessageOf(
      envelope({
        type: 'source.updated',
        actor: { kind: 'person', id: 'user:1', name: 'Maria Keller' },
        subject: { type: 'source', id: 's1', name: 'CRM', url: null },
        data: {
          operation: 'PUT /sources/:id',
          fields: ['config', 'schedule'],
          changes: [{ field: 'status', from: 'ACTIVE', to: 'PAUSED' }],
        },
      }),
    );
    expect(message.title).toBe('Source updated: CRM');
    expect(message.summary).toBeNull();
    expect(message.tone).toBe('info');
    expect(message.link).toBeNull();
    expect(message.facts).toEqual([
      { label: 'Workspace', value: 'Finance' },
      { label: 'By', value: 'Maria Keller' },
      { label: 'Changed', value: 'config, schedule' },
      { label: 'Changes', value: 'status: Active → Paused' },
    ]);
  });

  it('names the subject when the title does not already', () => {
    const message = chatMessageOf(
      envelope({
        type: 'governance.status_changed',
        subject: { type: 'asset', id: 'a', name: 'payments', url: null },
        data: { title: 'A table is now Certified' },
      }),
    );
    expect(message.facts).toContainEqual({ label: 'Asset', value: 'payments' });
  });

  it('keeps only absolute links: a chat cannot open an app-relative one', () => {
    const message = chatMessageOf(
      envelope({
        subject: { type: 'scan', id: 'r', name: 'x', url: '/finance/scans/r' },
      }),
    );
    expect(message.link).toBeNull();
  });

  it.each([
    ['healthy', 'success'],
    ['degraded', 'warning'],
    ['blocked', 'critical'],
    ['unavailable', 'critical'],
  ])('a Data Product that is now %s looks %s', (to, tone) => {
    const message = chatMessageOf(
      envelope({
        type: 'data_product.health_changed',
        data: { from: 'healthy', to },
      }),
    );
    expect(message.tone).toBe(tone);
  });

  it('says which rule made a Data Product unhealthy', () => {
    const message = chatMessageOf(
      envelope({
        type: 'data_product.health_changed',
        data: {
          to: 'degraded',
          summary: {
            causes: [
              {
                kind: 'upstream_quality',
                table: 'ledger.invoices',
                rule: 'Every invoice has a due date',
                detail: '60 rows',
              },
              {
                kind: 'blocked',
                table: 'ledger.rates',
                rule: null,
                detail: null,
              },
            ],
          },
        },
      }),
    );
    expect(message.summary).toBe(
      'ledger.invoices: Every invoice has a due date\nledger.rates',
    );
  });

  it('leaves out what only machines read', () => {
    const message = chatMessageOf(
      envelope({
        type: 'source.created',
        data: {
          by: 'user:b864c30c-f9e5-41cc-a67f-bec9956e596d',
          notificationEvent: 'source.first_scan',
          resources: ['source:1'],
          slug: 'a_b',
          ruleKey: 'every-invoice',
          fields: ['config', 'name'],
          requester: 'group:42',
        },
      }),
    );
    const labels = message.facts.map((fact) => fact.value).join(' ');
    expect(labels).not.toMatch(
      /user:|group:|source:|first_scan|a_b|every-|config/,
    );
  });

  it('says what an incident affects, and that it is over', () => {
    const incident = (type: string) =>
      chatMessageOf(
        {
          type,
          subject: { type: 'case', id: 'c', name: 'Weather: scans fail' },
          data: {
            automatic: true,
            severity: 'HIGH',
            affected: [
              { type: 'source', id: 's', name: 'Weather' },
              { type: 'workflow', id: 'w', name: 'Rain and sales' },
            ],
          },
        },
        'de',
      );
    expect(incident('case.created').tone).toBe('critical');
    expect(incident('case.created').facts).toContainEqual({
      label: 'Betroffen',
      value: 'Weather, Rain and sales',
    });
    expect(incident('case.closed').tone).toBe('success');
  });

  it('names everything an incident affects, and never half a name', () => {
    const affected = (count: number) =>
      dataFacts({
        affected: Array.from({ length: count }, (_, n) => ({
          type: 'data_product',
          id: `p${n}`,
          name: `Product ${n + 1} with quite a long name for a table`,
        })),
      })[0]?.value ?? '';
    expect(affected(13).split(', ')).toHaveLength(13);
    expect(affected(13)).not.toContain('…');
    const many = affected(60);
    expect(many.length).toBeLessThanOrEqual(900);
    const [names = '', more] = many.split(' … +');
    expect(names).toMatch(/for a table$/);
    expect(names.split(', ').length + Number(more)).toBe(60);
  });

  it('marks a test send', () => {
    expect(chatMessageOf(envelope({ test: true })).test).toBe(true);
  });

  it('caps the facts', () => {
    const data = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`count${i}`, i]),
    );
    expect(chatMessageOf(envelope({ data })).facts).toHaveLength(MAX_FACTS);
  });

  it('copes with a payload that is not an envelope', () => {
    const message = chatMessageOf({ data: 'nope', workspace: 7 });
    expect(message.title).toBe('Event');
    expect(message.workspace).toBe('Workspace');
    expect(message.facts).toEqual([{ label: 'Workspace', value: 'Workspace' }]);
  });

  it('reads every event in the catalogue', () => {
    for (const event of DOMAIN_EVENTS) {
      const payload = buildEnvelope(
        {
          id: 'e',
          type: event.type,
          occurredAt: new Date('2026-12-09T14:00:00Z'),
          actorRef: null,
          actorKind: 'system',
          channel: 'rest',
          subjectType: event.subjectType,
          subjectId: 'x',
          subjectName: 'Subject',
          subjectPath: '/x',
          data: event.example,
        },
        { id: 'ws', slug: 'ws', name: 'Workspace' },
        null,
        'https://app.example.com',
      ) as unknown as Record<string, unknown>;
      const message = chatMessageOf(payload);
      expect(message.title.length).toBeGreaterThan(0);
      expect(message.eventType).toBe(event.type);
      expect(message.link).toBe('https://app.example.com/ws/x');
      expect(message.facts.length).toBeLessThanOrEqual(MAX_FACTS);
    }
  });

  it('caps a long title', () => {
    const message = chatMessageOf(
      envelope({ data: { title: 't'.repeat(1000) } }),
    );
    expect([...message.title]).toHaveLength(250);
    expect(message.title.endsWith('…')).toBe(true);
  });
});

describe('chat messages in German', () => {
  it.each(['en', 'de'] as const)(
    'names every event, subject and fact of the catalogue in %s',
    (language) => {
      const de = CHAT_TEXT[language];
      for (const event of DOMAIN_EVENTS) {
        expect([event.type, de.events[event.type]]).toEqual([
          event.type,
          expect.any(String),
        ]);
        expect([event.subjectType, de.subjects[event.subjectType]]).toEqual([
          event.subjectType,
          expect.any(String),
        ]);
        for (const key of Object.keys(event.example).filter(isFactKey)) {
          expect([key, de.facts[key]]).toEqual([key, expect.any(String)]);
        }
      }
    },
  );

  it('writes what Classifyre says in German, and names as typed', () => {
    const message = chatMessageOf(
      envelope({
        type: 'source.updated',
        actor: { kind: 'agent', id: 'agent:1' },
        subject: { type: 'source', id: 's1', name: 'CRM', url: null },
        data: {
          severity: 'MEDIUM',
          rowCount: 1204,
          fields: ['config'],
          paused: true,
        },
      }),
      'de',
    );
    expect(message.title).toBe('Quelle geändert: CRM');
    expect(message.language).toBe('de');
    expect(message.facts).toEqual([
      { label: 'Arbeitsbereich', value: 'Finance' },
      { label: 'Priorität', value: 'Mittel' },
      { label: 'Von', value: 'Ein KI-Agent' },
      { label: 'Zeilen', value: '1.204' },
      { label: 'Geändert', value: 'config' },
      { label: 'Paused', value: 'Ja' },
    ]);
  });

  it("names the event itself rather than using a notification's English title", () => {
    const message = chatMessageOf(envelope(), 'de');
    expect(message.title).toBe('Scan fehlgeschlagen: Finance share');
    // The event's own sentence is kept as it was recorded.
    expect(message.summary).toBe('Connection refused by the server.');
    expect(eventTitle('scan.failed', 'de')).toBe('Scan fehlgeschlagen');
  });

  it('counts unnamed items in German', () => {
    expect(dataFacts({ items: [{ a: 1 }] }, 'de')).toEqual([
      { label: 'Items', value: '1 Eintrag' },
    ]);
  });
});

describe('dataFacts', () => {
  it('formats values for people and leaves ids and objects out', () => {
    expect(
      dataFacts({
        sourceId: 'abc',
        id: 'x',
        findingIds: ['a'],
        durationMs: 184_220,
        assetsCreated: 1200,
        triggerType: 'SCHEDULED',
        export: null,
        nested: { a: 1 },
        empty: '',
        tables: [{ id: 't', sqlName: 'finance.public.payments' }],
        retried: false,
      }),
    ).toEqual([
      { label: 'Duration', value: '3 min 4 s' },
      { label: 'Assets created', value: '1,200' },
      { label: 'Trigger', value: 'Scheduled' },
      { label: 'Tables', value: 'finance.public.payments' },
      { label: 'Retried', value: 'No' },
    ]);
  });

  it('counts a list of objects it cannot name', () => {
    expect(dataFacts({ items: [{ a: 1 }, { b: 2 }] })).toEqual([
      { label: 'Items', value: '2 items' },
    ]);
  });
});

describe('eventTitle and toneOf', () => {
  it.each([
    ['scan.failed', 'Scan failed'],
    ['access_request.created', 'Access request created'],
    ['inquiry.new_matches', 'New watch matches'],
    ['source.first_scan', 'First scan finished'],
  ])('titles %s', (type, title) => {
    expect(eventTitle(type)).toBe(title);
  });

  it.each([
    ['scan.completed', 'CRITICAL', 'critical'],
    ['scan.completed', 'medium', 'warning'],
    ['scan.failed', undefined, 'critical'],
    ['governance.quality_failing', undefined, 'critical'],
    ['access_request.denied', undefined, 'warning'],
    ['scan.recovered', undefined, 'success'],
    ['case.created', undefined, 'info'],
    ['case.created', 'UNKNOWN', 'info'],
  ])('tones %s with severity %s as %s', (type, severity, tone) => {
    expect(toneOf(type, severity)).toBe(tone);
  });
});
