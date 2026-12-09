import { chatMessageOf } from './chat-message';
import {
  DISCORD_WEBHOOK_URL,
  envelope,
  httpResult,
  prepareInput,
  VALID_CONFIGS,
} from './destination.fixtures';
import { discordDestination, discordEmbed } from './discord';

describe('discordEmbed', () => {
  it('renders one embed: title, link, colour, fields, footer, time', () => {
    expect(discordEmbed(chatMessageOf(envelope()))).toEqual({
      title: 'Scan failed: Finance share',
      url: 'https://classifyre.example.com/finance/sources/src-1',
      description: 'Connection refused by the server.',
      color: 0xd92d20,
      fields: [
        { name: 'Workspace', value: 'Finance', inline: true },
        { name: 'Severity', value: 'High', inline: true },
      ],
      footer: { text: 'Finance · scan.failed' },
      timestamp: '2026-12-09T14:03:27.512Z',
    });
  });

  it('escapes markdown in what someone typed', () => {
    const embed = discordEmbed(
      chatMessageOf(
        envelope({ data: { message: '[click](http://evil) **now**' } }),
      ),
    );
    expect(embed.description).toBe(
      '\\[click\\]\\(http://evil\\) \\*\\*now\\*\\*',
    );
  });

  it('keeps all text within 6000 characters', () => {
    const data = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`k${i}`, 'v'.repeat(1000)]),
    );
    const embed = discordEmbed(
      chatMessageOf(envelope({ data: { ...data, message: 'm'.repeat(5000) } })),
    );
    const size =
      embed.title.length +
      (embed.description?.length ?? 0) +
      embed.footer.text.length +
      embed.fields.reduce((sum, f) => sum + f.name.length + f.value.length, 0);
    expect(size).toBeLessThanOrEqual(6000);
    expect(embed.description?.length).toBeLessThanOrEqual(4096);
  });

  it('marks a test send', () => {
    const embed = discordEmbed(chatMessageOf(envelope({ test: true })));
    expect(embed.title).toMatch(/^\[Test\]/);
    expect(embed.description).toContain('Test event');
  });
});

describe('Discord destination', () => {
  const destination = discordDestination;

  it('takes a channel webhook URL, dropping its query', () => {
    expect(
      destination.parse({
        settings: {},
        credentials: { webhookUrl: `${DISCORD_WEBHOOK_URL}?wait=true` },
      }),
    ).toEqual({
      settings: {},
      credentials: { webhookUrl: DISCORD_WEBHOOK_URL },
    });
    expect(() =>
      destination.parse({
        settings: {},
        credentials: {
          webhookUrl: DISCORD_WEBHOOK_URL.replace('/api/', '/api/v10/'),
        },
      }),
    ).not.toThrow();
  });

  it.each([
    [
      'another host',
      {
        webhookUrl:
          'https://discord.example.com/api/webhooks/123456789012345678/x',
      },
      {},
      /Discord webhook URL/,
    ],
    [
      'another path',
      { webhookUrl: 'https://discord.com/channels/123456789012345678/1' },
      {},
      /look like/,
    ],
    [
      'a thread that is not an id',
      { webhookUrl: DISCORD_WEBHOOK_URL },
      { threadId: 'general' },
      /thread id/,
    ],
    [
      'a name Discord refuses',
      { webhookUrl: DISCORD_WEBHOOK_URL },
      { username: 'Discord bot' },
      /refuses/,
    ],
  ])('refuses %s', (_case, credentials, settings, message) => {
    expect(() => destination.parse({ settings, credentials })).toThrow(message);
  });

  it('posts to the thread, mentions off, the token kept out of the log', () => {
    const config = destination.parse(VALID_CONFIGS.discord);
    const prepared = destination.prepare(prepareInput(config));
    expect(prepared.url).toBe(
      `${DISCORD_WEBHOOK_URL}?thread_id=987654321098765432`,
    );
    expect(prepared.logUrl).toBe(
      'https://discord.com/api/webhooks/123456789012345678/…?thread_id=987654321098765432',
    );
    expect(JSON.parse(prepared.body)).toMatchObject({
      username: 'Data alerts',
      allowed_mentions: { parse: [] },
    });
  });

  it('signs as Classifyre when no name is set', () => {
    const config = destination.parse({
      settings: {},
      credentials: { webhookUrl: DISCORD_WEBHOOK_URL },
    });
    expect(
      JSON.parse(destination.prepare(prepareInput(config)).body).username,
    ).toBe('Classifyre');
  });

  it('reads 204 as success, 404 as gone, and 429 with its wait', () => {
    expect(destination.outcome(httpResult({ status: 204 })).verdict).toBe(
      'success',
    );
    expect(
      destination.outcome(
        httpResult({
          status: 404,
          body: '{"message":"Unknown Webhook","code":10015}',
        }),
      ),
    ).toEqual({
      verdict: 'gone',
      retryAfterMs: null,
      error: 'Discord: Unknown Webhook',
    });
    expect(
      destination.outcome(
        httpResult({
          status: 429,
          headers: { 'retry-after': '3' },
          body: '{"message":"You are being rate limited.","retry_after":2.5,"global":false}',
        }),
      ),
    ).toMatchObject({ verdict: 'retry', retryAfterMs: 3000 });
  });
});
