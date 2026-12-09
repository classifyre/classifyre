import {
  DISCORD_WEBHOOK_URL,
  SLACK_BOT_TOKEN,
  SLACK_WEBHOOK_URL,
  TEAMS_WORKFLOW_URL,
  TELEGRAM_BOT_TOKEN,
} from './destination.fixtures';
import { redactHeaders, redactSecrets, secretFragments } from './redaction';

const scrub = (text: string, credentials: Record<string, string>) =>
  redactSecrets(text, secretFragments(credentials));

describe('secret redaction', () => {
  it('removes a whole secret, and leaves short values alone', () => {
    expect(
      scrub(`token ${SLACK_BOT_TOKEN} refused`, { botToken: SLACK_BOT_TOKEN }),
    ).toBe('token … refused');
    expect(redactSecrets('abc', ['abc'])).toBe('abc');
    expect(redactSecrets(null, ['x'.repeat(20)])).toBeNull();
  });

  it("removes a webhook URL's token path even when only the path is echoed", () => {
    const text = scrub(
      'POST /services/T0001ABCD/B0002EFGH/abcdefghijklmnopqrstuvwx: no_service',
      { webhookUrl: SLACK_WEBHOOK_URL },
    );
    expect(text).toBe('POST /services/T0001ABCD/B0002EFGH/…: no_service');
  });

  it("removes a Teams workflow's sig, plain and URL-encoded", () => {
    const sig = new URL(TEAMS_WORKFLOW_URL).searchParams.get('sig')!;
    const credentials = { workflowUrl: TEAMS_WORKFLOW_URL };
    expect(scrub(`The sig ${sig} is invalid`, credentials)).toBe(
      'The sig … is invalid',
    );
    expect(
      scrub(`url=${encodeURIComponent(TEAMS_WORKFLOW_URL)}`, credentials),
    ).toBe('url=…');
  });

  it("removes the secret half of a Telegram token, keeping the bot's id", () => {
    const secret = TELEGRAM_BOT_TOKEN.split(':')[1];
    expect(
      scrub(`bot 123456789 with ${secret} unauthorised`, {
        botToken: TELEGRAM_BOT_TOKEN,
      }),
    ).toBe('bot 123456789 with … unauthorised');
  });

  it("removes a Discord webhook's token, keeping its numeric id", () => {
    const token = DISCORD_WEBHOOK_URL.split('/').pop()!;
    expect(
      scrub(`webhooks/123456789012345678/${token}`, {
        webhookUrl: DISCORD_WEBHOOK_URL,
      }),
    ).toBe('webhooks/123456789012345678/…');
  });

  it('scrubs header values', () => {
    const fragments = secretFragments({ webhookUrl: DISCORD_WEBHOOK_URL });
    expect(
      redactHeaders(
        { location: DISCORD_WEBHOOK_URL, 'x-ratelimit-limit': '5' },
        fragments,
      ),
    ).toEqual({ location: '…', 'x-ratelimit-limit': '5' });
    expect(redactHeaders({ a: 'b' }, [])).toEqual({ a: 'b' });
  });
});
