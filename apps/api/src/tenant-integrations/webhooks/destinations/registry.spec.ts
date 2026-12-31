import { CHAT_LANGUAGES, CHAT_TEXT } from './chat-text';
import { Webhook } from 'standardwebhooks';
import { DOMAIN_EVENTS } from '../../../events/domain-event-catalog';
import { buildEnvelope } from '../webhook-envelope';
import { newSigningSecret } from '../webhook-signer';
import { customDestination } from './custom';
import {
  DESTINATION_KINDS,
  DestinationConfigError,
  parseFields,
  providerUrl,
  field,
} from './destination';
import { envelope, prepareInput, VALID_CONFIGS } from './destination.fixtures';
import {
  credentialPreview,
  DESTINATIONS,
  destinationFor,
  destinationKind,
  initialConfig,
  mergeConfig,
} from './registry';
import {
  openCredentials,
  sealCredentials,
  storedConfig,
} from './stored-config';

describe('destination registry', () => {
  it('has one destination per kind, under its own kind', () => {
    expect(Object.keys(DESTINATIONS)).toEqual([...DESTINATION_KINDS]);
    for (const kind of DESTINATION_KINDS) {
      expect(DESTINATIONS[kind].kind).toBe(kind);
    }
  });

  it('signs custom endpoints only, and keeps every chat secret a secret field', () => {
    for (const destination of Object.values(DESTINATIONS)) {
      expect(destination.signed).toBe(destination.kind === 'custom');
      expect(destination.ownUrl).toBe(destination.kind === 'custom');
      for (const spec of destination.fields) {
        if (spec.type === 'token' || /url/i.test(spec.key)) {
          expect(spec.secret).toBe(true);
        }
      }
    }
  });

  it('treats an unknown stored kind as custom, and refuses one on input', () => {
    expect(destinationFor('pager')).toBe(customDestination);
    expect(destinationKind(undefined)).toBe('custom');
    expect(destinationKind('telegram')).toBe('telegram');
    expect(() => destinationKind('pager')).toThrow(DestinationConfigError);
  });

  describe.each(DESTINATION_KINDS.filter((kind) => kind !== 'custom'))(
    '%s',
    (kind) => {
      const destination = DESTINATIONS[kind];
      const config = destination.parse(VALID_CONFIGS[kind]);
      const secrets = Object.values(config.credentials);

      it('describes where it sends as a URL on the host it sends to', () => {
        // Lists show who cannot manage a webhook only this URL's origin.
        const described = new URL(destination.describe(config));
        const sent = new URL(destination.prepare(prepareInput(config)).url);
        expect(described.origin).toBe(sent.origin);
      });

      it('writes in English unless another language is chosen', () => {
        expect(destination.fields.map((spec) => spec.key)).toContain(
          'language',
        );
        const body = (language?: string) =>
          destination.prepare(
            prepareInput(
              destination.parse({
                ...config,
                settings: language
                  ? { ...config.settings, language }
                  : config.settings,
              }),
              { payload: envelope({ data: { severity: 'HIGH' } }) },
            ),
          ).body;
        expect(body()).toContain('Scan failed');
        expect(body('de')).toContain('Scan fehlgeschlagen');
        expect(body('de')).not.toContain('Scan failed');
        for (const language of CHAT_LANGUAGES)
          expect(body(language)).toContain(
            CHAT_TEXT[language].events['scan.failed'],
          );
        expect(() =>
          destination.parse({
            ...config,
            settings: { ...config.settings, language: 'xx' },
          }),
        ).toThrow(`language must be one of ${CHAT_LANGUAGES.join(', ')}.`);
      });

      it('never describes or logs a secret', () => {
        const prepared = destination.prepare(prepareInput(config));
        for (const secret of secrets) {
          expect(destination.describe(config)).not.toContain(secret);
          expect(prepared.logUrl).not.toContain(secret);
          expect(JSON.stringify(prepared.logHeaders)).not.toContain(secret);
          expect(prepared.body).not.toContain(secret);
        }
      });

      it('sends JSON over https to a fixed host for every event', () => {
        for (const event of DOMAIN_EVENTS) {
          const payload = buildEnvelope(
            {
              id: 'e',
              type: event.type,
              occurredAt: new Date('2026-12-09T14:00:00Z'),
              actorRef: 'user:1',
              actorKind: 'person',
              channel: 'rest',
              subjectType: event.subjectType,
              subjectId: 'x',
              subjectName: 'Subject <b>&</b>',
              subjectPath: '/x',
              data: event.example,
            },
            { id: 'ws', slug: 'ws', name: 'Workspace' },
            'Maria Keller',
            'https://app.example.com',
          ) as unknown as Record<string, unknown>;
          const prepared = destination.prepare(
            prepareInput(config, { payload }),
          );
          expect(new URL(prepared.url).protocol).toBe('https:');
          expect(prepared.headers['content-type']).toMatch(/application\/json/);
          expect(() => JSON.parse(prepared.body)).not.toThrow();
        }
      });

      it('is not signed', () => {
        const prepared = destination.prepare(prepareInput(config));
        expect(prepared.headers['webhook-signature']).toBeUndefined();
      });
    },
  );
});

describe('custom destination', () => {
  it('sends the envelope signed per Standard Webhooks, signature not logged', () => {
    const secret = newSigningSecret();
    const input = prepareInput(VALID_CONFIGS.custom, {
      secrets: [secret],
      at: new Date(),
    });
    const prepared = customDestination.prepare(input);
    expect(prepared.url).toBe('https://hooks.example.com/classifyre');
    expect(JSON.parse(prepared.body)).toEqual(input.payload);
    expect(prepared.logHeaders['webhook-signature']).toBeUndefined();
    expect(prepared.logHeaders['webhook-id']).toBe('evt_1');
    expect(new Webhook(secret).verify(prepared.body, prepared.headers)).toEqual(
      input.payload,
    );
  });
});

describe('configuration helpers', () => {
  it('parses fields: trims, drops empty and unknown, keeps secrets apart', () => {
    expect(
      parseFields(
        [
          field('token', 'token', { secret: true, required: true }),
          field('chat', 'text'),
          field('quiet', 'boolean'),
        ],
        {
          settings: { chat: '  ', quiet: false, other: 'x' },
          credentials: { token: ' abc ', stray: 'y' },
        },
      ),
    ).toEqual({ settings: { quiet: false }, credentials: { token: 'abc' } });
  });

  it('refuses a value that is too long or not text', () => {
    const spec = [field('chat', 'text', { maxLength: 3 })];
    expect(() =>
      parseFields(spec, { settings: { chat: 'abcd' }, credentials: {} }),
    ).toThrow(/at most 3/);
    expect(() =>
      parseFields(spec, {
        settings: { chat: 5 as unknown as string },
        credentials: {},
      }),
    ).toThrow(/must be text/);
  });

  it('pins provider URLs to their hosts', () => {
    expect(
      providerUrl('https://a.example.com/x', ['.example.com'], 'U').host,
    ).toBe('a.example.com');
    expect(() =>
      providerUrl('https://example.com.evil.test/x', ['.example.com'], 'U'),
    ).toThrow(DestinationConfigError);
    expect(() =>
      providerUrl('https://user:pw@a.example.com/x', ['.example.com'], 'U'),
    ).toThrow(DestinationConfigError);
  });

  it('merges a change: settings whole, secrets only where given', () => {
    const current = {
      settings: { chatId: '1', silent: true },
      credentials: { botToken: 'old-token' },
    };
    expect(mergeConfig(current, { settings: { chatId: '2' } })).toEqual({
      settings: { chatId: '2' },
      credentials: { botToken: 'old-token' },
    });
    expect(mergeConfig(current, { credentials: { botToken: '' } })).toEqual(
      current,
    );
    expect(
      mergeConfig(current, { credentials: { botToken: 'new-token' } })
        .credentials,
    ).toEqual({ botToken: 'new-token' });
    expect(() =>
      mergeConfig(current, { credentials: { botToken: 5 } }),
    ).toThrow(/must be text/);
    expect(() => mergeConfig(current, { settings: ['x'] })).toThrow(
      /must be an object/,
    );
  });

  it('reads a first configuration, nothing given as empty', () => {
    expect(initialConfig({})).toEqual({ settings: {}, credentials: {} });
    expect(() => initialConfig({ credentials: 'token' })).toThrow(
      /must be an object/,
    );
  });

  it('previews only the end of a secret, and nothing of a short one', () => {
    expect(credentialPreview('123456789:AAHdqTcvCH1vGWJx')).toBe('…GWJx');
    expect(credentialPreview('short')).toBe('…');
  });
});

describe('stored configuration', () => {
  const cipher = {
    encryptString: (value: string) =>
      `enc:${Buffer.from(value).toString('base64')}`,
    decryptString: (value: string) =>
      Buffer.from(value.replace(/^enc:/, ''), 'base64').toString(),
  };

  it('seals secrets as one encrypted object and opens them again', () => {
    const sealed = sealCredentials({ botToken: 'secret-token' }, cipher);
    expect(sealed).not.toContain('secret-token');
    expect(openCredentials(sealed, cipher)).toEqual({
      botToken: 'secret-token',
    });
    expect(
      storedConfig(
        { settings: { chatId: '1' }, credentialsEnc: sealed },
        cipher,
      ),
    ).toEqual({
      settings: { chatId: '1' },
      credentials: { botToken: 'secret-token' },
    });
  });

  it('stores nothing for no secrets, and reads nothing as none', () => {
    expect(sealCredentials({}, cipher)).toBeNull();
    expect(openCredentials(null, cipher)).toEqual({});
    expect(openCredentials(cipher.encryptString('[1]'), cipher)).toEqual({});
  });
});
