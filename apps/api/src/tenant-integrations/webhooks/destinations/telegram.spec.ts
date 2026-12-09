import { chatMessageOf } from './chat-message';
import {
  envelope,
  httpResult,
  prepareInput,
  TELEGRAM_BOT_TOKEN,
  VALID_CONFIGS,
} from './destination.fixtures';
import {
  TELEGRAM_TEXT_MAX,
  telegramDestination,
  telegramText,
} from './telegram';

describe('telegramText', () => {
  it('renders a title, summary, facts, link and context in HTML', () => {
    expect(telegramText(chatMessageOf(envelope()))).toBe(
      [
        '🔴 <b>Scan failed: Finance share</b>',
        'Connection refused by the server.',
        '',
        '<b>Workspace:</b> Finance',
        '<b>Severity:</b> High',
        '',
        '<a href="https://classifyre.example.com/finance/sources/src-1">Open in Classifyre</a>',
        '<i>Finance · scan.failed · 2026-12-09 14:03 UTC</i>',
      ].join('\n'),
    );
  });

  it('escapes everything someone typed', () => {
    const text = telegramText(
      chatMessageOf(
        envelope({
          data: { title: '<a href="http://evil">x</a> & co', message: '<b>' },
        }),
      ),
    );
    expect(text).toContain(
      '&lt;a href=&quot;http://evil&quot;&gt;x&lt;/a&gt; &amp; co',
    );
    expect(text).not.toContain('href="http://evil"');
  });

  it('fits 4096 characters, dropping facts and then cutting the summary', () => {
    const data = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`k${i}`, 'v'.repeat(300)]),
    );
    const text = telegramText(
      chatMessageOf(envelope({ data: { ...data, message: 'm'.repeat(5000) } })),
    );
    expect(text.length).toBeLessThanOrEqual(TELEGRAM_TEXT_MAX);
    expect(text).toContain('Open in Classifyre');
  });

  it('marks a test send', () => {
    const text = telegramText(chatMessageOf(envelope({ test: true })));
    expect(text).toContain('<b>[Test] ');
    expect(text).toContain(
      '<i>Test event: example data, nothing happened.</i>',
    );
  });
});

describe('Telegram destination', () => {
  const destination = telegramDestination;

  it('takes a bot token, a chat, a topic and silence', () => {
    expect(destination.parse(VALID_CONFIGS.telegram)).toEqual({
      settings: {
        chatId: '-1001234567890',
        messageThreadId: '42',
        silent: true,
      },
      credentials: { botToken: TELEGRAM_BOT_TOKEN },
    });
    expect(
      destination.parse({
        settings: { chatId: '@data_alerts' },
        credentials: { botToken: TELEGRAM_BOT_TOKEN },
      }).settings,
    ).toEqual({ chatId: '@data_alerts' });
  });

  it.each([
    [
      'a malformed token',
      { botToken: 'not-a-token' },
      { chatId: '1' },
      /bot token/,
    ],
    [
      'a chat that is neither id nor @name',
      { botToken: TELEGRAM_BOT_TOKEN },
      { chatId: 'data alerts' },
      /chat id/,
    ],
    [
      'a topic that is not a number',
      { botToken: TELEGRAM_BOT_TOKEN },
      { chatId: '1', messageThreadId: 'general' },
      /topic/,
    ],
    [
      'silence that is not a boolean',
      { botToken: TELEGRAM_BOT_TOKEN },
      { chatId: '1', silent: 'yes' },
      /silent/,
    ],
  ])('refuses %s', (_case, credentials, settings, message) => {
    expect(() => destination.parse({ settings, credentials })).toThrow(message);
  });

  it('puts the token in the URL and nowhere it is kept', () => {
    const config = destination.parse(VALID_CONFIGS.telegram);
    const prepared = destination.prepare(prepareInput(config));
    expect(prepared.url).toBe(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
    );
    expect(prepared.logUrl).toBe(
      'https://api.telegram.org/bot123456789:…/sendMessage',
    );
    expect(destination.describe(config)).toBe(
      'https://api.telegram.org/bot123456789:…/sendMessage?chat_id=-1001234567890&message_thread_id=42',
    );
    expect(JSON.parse(prepared.body)).toMatchObject({
      chat_id: '-1001234567890',
      message_thread_id: 42,
      parse_mode: 'HTML',
      disable_notification: true,
      link_preview_options: { is_disabled: true },
    });
  });

  it('leaves out a topic and silence that are not set', () => {
    const config = destination.parse({
      settings: { chatId: '-1001' },
      credentials: { botToken: TELEGRAM_BOT_TOKEN },
    });
    const body = JSON.parse(destination.prepare(prepareInput(config)).body);
    expect(body.message_thread_id).toBeUndefined();
    expect(body.disable_notification).toBeUndefined();
  });

  it('reads success, flood control and a migrated group', () => {
    expect(
      destination.outcome(httpResult({ body: '{"ok":true,"result":{}}' })),
    ).toEqual({ verdict: 'success', retryAfterMs: null, error: null });
    expect(
      destination.outcome(
        httpResult({
          status: 429,
          body: '{"ok":false,"error_code":429,"description":"Too Many Requests: retry after 17","parameters":{"retry_after":17}}',
        }),
      ),
    ).toEqual({
      verdict: 'retry',
      retryAfterMs: 17_000,
      error: 'Telegram: Too Many Requests: retry after 17',
    });
    const migrated = destination.outcome(
      httpResult({
        status: 400,
        body: '{"ok":false,"error_code":400,"description":"Bad Request: group chat was upgraded to a supergroup chat","parameters":{"migrate_to_chat_id":-1009876543210}}',
      }),
    );
    expect(migrated.verdict).toBe('permanent');
    expect(migrated.error).toContain('set the chat id to -1009876543210');
    expect(
      destination.outcome(
        httpResult({
          status: 403,
          body: '{"ok":false,"error_code":403,"description":"Forbidden: bot was kicked from the supergroup chat"}',
        }),
      ).verdict,
    ).toBe('permanent');
  });

  it('reads a 200 that says ok: false as not sent', () => {
    expect(
      destination.outcome(
        httpResult({
          body: '{"ok":false,"description":"Bad Request: chat not found"}',
        }),
      ),
    ).toEqual({
      verdict: 'permanent',
      retryAfterMs: null,
      error: 'Telegram: Bad Request: chat not found',
    });
    expect(
      destination.outcome(
        httpResult({ body: '{"ok":false,"parameters":{"retry_after":3}}' }),
      ),
    ).toEqual({
      verdict: 'retry',
      retryAfterMs: 3000,
      error: 'Telegram: not sent',
    });
  });
});
