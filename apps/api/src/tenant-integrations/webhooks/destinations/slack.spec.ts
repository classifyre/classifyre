import { chatMessageOf } from './chat-message';
import {
  envelope,
  httpResult,
  prepareInput,
  SLACK_BOT_TOKEN,
  SLACK_WEBHOOK_URL,
  VALID_CONFIGS,
} from './destination.fixtures';
import {
  SLACK_POST_MESSAGE_URL,
  slackBotDestination,
  slackMessage,
  slackWebhookDestination,
} from './slack';

type Block = { type: string; text?: { text: string }; fields?: unknown[] };

describe('slackMessage', () => {
  it('renders a header, summary, facts, link and context', () => {
    const body = slackMessage(chatMessageOf(envelope()));
    const blocks = body.blocks as Block[];
    expect(body.text).toBe('Scan failed: Finance share (Finance)');
    expect(body.unfurl_links).toBe(false);
    expect(blocks.map((block) => block.type)).toEqual([
      'header',
      'section',
      'section',
      'section',
      'context',
    ]);
    expect(blocks[0].text?.text).toBe('🔴 Scan failed: Finance share');
    expect(blocks[1].text?.text).toBe('Connection refused by the server.');
    expect(blocks[2].fields).toContainEqual({
      type: 'mrkdwn',
      text: '*Workspace*\nFinance',
    });
    expect(blocks[3].text?.text).toBe(
      '<https://classifyre.example.com/finance/sources/src-1|Open in Classifyre>',
    );
    const seconds = Date.parse('2026-12-09T14:03:27Z') / 1000;
    expect(JSON.stringify(blocks[4])).toContain(
      `<!date^${seconds}^{date_short_pretty} at {time}|2026-12-09 14:03 UTC>`,
    );
  });

  it('neutralises mentions and links someone typed', () => {
    const body = slackMessage(
      chatMessageOf(
        envelope({ data: { message: '<!channel> see <http://x|y>' } }),
      ),
    );
    const text = JSON.stringify(body.blocks);
    expect(text).not.toContain('<!channel>');
    expect(text).toContain('&lt;!channel&gt;');
  });

  it('stays within the Block Kit limits', () => {
    const data = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`k${i}`, 'v'.repeat(5000)]),
    );
    const blocks = slackMessage(
      chatMessageOf(envelope({ data: { ...data, title: 'T'.repeat(400) } })),
    ).blocks as Block[];
    expect([...(blocks[0].text?.text ?? '')].length).toBeLessThanOrEqual(150);
    const fields = blocks.find((block) => block.fields)?.fields ?? [];
    expect(fields.length).toBeLessThanOrEqual(10);
  });

  it('marks a test send', () => {
    const body = slackMessage(chatMessageOf(envelope({ test: true })));
    expect(body.text).toMatch(/^\[Test\]/);
    expect(JSON.stringify(body.blocks)).toContain('Test event');
  });
});

describe('Slack incoming webhook', () => {
  const destination = slackWebhookDestination;

  it('takes a hooks.slack.com URL and drops any query', () => {
    expect(
      destination.parse({
        settings: {},
        credentials: { webhookUrl: `  ${SLACK_WEBHOOK_URL}?x=1  ` },
      }).credentials.webhookUrl,
    ).toBe(SLACK_WEBHOOK_URL);
  });

  it.each([
    ['another host', 'https://hooks.example.com/services/T1/B1/abc'],
    ['plain http', SLACK_WEBHOOK_URL.replace('https', 'http')],
    ['a workflow trigger', 'https://hooks.slack.com/triggers/T1/123/abc'],
    ['a port', 'https://hooks.slack.com:8443/services/T1/B1/abc'],
    ['not a URL', 'hooks.slack.com'],
  ])('refuses %s', (_case, webhookUrl) => {
    expect(() =>
      destination.parse({ settings: {}, credentials: { webhookUrl } }),
    ).toThrow(/Slack webhook URL/);
  });

  it('refuses a missing URL', () => {
    expect(() => destination.parse({ settings: {}, credentials: {} })).toThrow(
      /webhookUrl is required/,
    );
  });

  it('describes and logs the target without its token', () => {
    const config = destination.parse(VALID_CONFIGS.slack);
    expect(destination.describe(config)).toBe(
      'https://hooks.slack.com/services/T0001ABCD/B0002EFGH/…',
    );
    const prepared = destination.prepare(prepareInput(config));
    expect(prepared.url).toBe(SLACK_WEBHOOK_URL);
    expect(prepared.logUrl).not.toContain('abcdefghijklmnopqrstuvwx');
    expect(JSON.parse(prepared.body).blocks).toBeDefined();
  });

  it('reads the plain-text error Slack answers with', () => {
    expect(
      destination.outcome(
        httpResult({ status: 404, body: 'channel_not_found' }),
      ),
    ).toEqual({
      verdict: 'permanent',
      retryAfterMs: null,
      error: 'Slack: channel_not_found',
    });
    expect(
      destination.outcome(
        httpResult({ status: 410, body: 'channel_is_archived' }),
      ).verdict,
    ).toBe('gone');
    expect(
      destination.outcome(httpResult({ status: 200, body: 'ok' })),
    ).toEqual({ verdict: 'success', retryAfterMs: null, error: null });
  });
});

describe('Slack app with a bot token', () => {
  const destination = slackBotDestination;

  it('takes a bot token and a channel', () => {
    expect(destination.parse(VALID_CONFIGS.slack_bot)).toEqual({
      settings: { channel: '#data-alerts' },
      credentials: { botToken: SLACK_BOT_TOKEN },
    });
    expect(
      destination.parse({
        settings: { channel: 'C0123ABCD' },
        credentials: { botToken: SLACK_BOT_TOKEN },
      }).settings.channel,
    ).toBe('C0123ABCD');
  });

  it.each([
    ['a user token', { botToken: 'xoxp-1-2-3' }, { channel: '#a' }, /xoxb-/],
    [
      'a channel with spaces',
      { botToken: SLACK_BOT_TOKEN },
      { channel: 'data alerts' },
      /channel/,
    ],
    ['no channel', { botToken: SLACK_BOT_TOKEN }, {}, /channel is required/],
  ])('refuses %s', (_case, credentials, settings, message) => {
    expect(() => destination.parse({ settings, credentials })).toThrow(message);
  });

  it('posts to chat.postMessage, the token in a header the log never keeps', () => {
    const config = destination.parse(VALID_CONFIGS.slack_bot);
    const prepared = destination.prepare(prepareInput(config));
    expect(prepared.url).toBe(SLACK_POST_MESSAGE_URL);
    expect(prepared.headers.authorization).toBe(`Bearer ${SLACK_BOT_TOKEN}`);
    expect(prepared.logHeaders.authorization).toBeUndefined();
    expect(JSON.parse(prepared.body).channel).toBe('#data-alerts');
    expect(destination.describe(config)).not.toContain(SLACK_BOT_TOKEN);
  });

  it.each([
    [200, '{"ok":true}', 'success', null],
    [
      200,
      '{"ok":false,"error":"channel_not_found"}',
      'permanent',
      'Slack: channel_not_found',
    ],
    [
      200,
      '{"ok":false,"error":"not_in_channel"}',
      'permanent',
      'Slack: not_in_channel',
    ],
    [
      200,
      '{"ok":false,"error":"internal_error"}',
      'retry',
      'Slack: internal_error',
    ],
    [429, '{"ok":false,"error":"ratelimited"}', 'retry', 'Slack: ratelimited'],
    [503, '', 'retry', null],
  ])('reads HTTP %d %s as %s', (status, body, verdict, error) => {
    const outcome = destination.outcome(
      httpResult({ status, body, headers: { 'retry-after': '30' } }),
    );
    expect(outcome.verdict).toBe(verdict);
    expect(outcome.error).toBe(error);
    if (status === 429) expect(outcome.retryAfterMs).toBe(30_000);
  });
});
