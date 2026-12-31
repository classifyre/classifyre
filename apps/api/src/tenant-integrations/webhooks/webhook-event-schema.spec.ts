import * as fs from 'fs';
import * as path from 'path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { DOMAIN_EVENTS } from '../../events/domain-event-catalog';
import { buildEnvelope } from './webhook-envelope';

const schema = JSON.parse(
  fs.readFileSync(
    path.resolve(
      __dirname,
      '../../../../../packages/schemas/src/schemas/webhook_event.json',
    ),
    'utf8',
  ),
) as { properties: { type: { enum: string[] } } };

describe('webhook_event.json', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  it('lists exactly the catalogue event types', () => {
    expect([...schema.properties.type.enum].sort()).toEqual(
      DOMAIN_EVENTS.map((event) => event.type).sort(),
    );
  });

  it.each(DOMAIN_EVENTS.map((event) => [event.type, event] as const))(
    'the %s example is a valid body',
    (_type, event) => {
      const envelope = buildEnvelope(
        {
          id: 'evt_1',
          type: event.type,
          occurredAt: new Date('2026-12-09T10:00:00Z'),
          actorRef: 'user:abc',
          actorKind: 'person',
          channel: 'rest',
          subjectType: event.subjectType,
          subjectId: 'sub-1',
          subjectName: 'Example',
          subjectPath: '/sources/sub-1',
          data: event.example,
        },
        { id: 'ws-1', slug: 'finance', name: 'Finance' },
        'Maria Keller',
        'https://classifyre.example.com',
      );
      expect(validate(envelope) ? null : validate.errors).toBeNull();
      expect(validate({ ...envelope, test: true })).toBe(true);
    },
  );
});
