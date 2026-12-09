import {
  chatMessageOf,
  testPrefix,
  wordsOf,
  TONE_MARKS,
  type ChatMessage,
} from './chat-message';
import {
  DestinationConfigError,
  LANGUAGE_FIELD,
  languageOf,
  field,
  jsonBody,
  jsonHeaders,
  parseFields,
  providerError,
  providerUrl,
  setting,
  statusOutcome,
  type DestinationOutcome,
  type WebhookDestination,
} from './destination';
import { clip, escapeSlack, formatUtc, slackLinkUrl } from './message-text';

/**
 * Slack, two ways in (docs.slack.dev):
 *
 * - `slack`: an incoming webhook. Its URL carries the token and is bound to
 *   the channel chosen when it was installed; the payload cannot change it.
 * - `slack_bot`: a Slack app's bot token (`xoxb-`) and a channel chosen here,
 *   sent with `chat.postMessage`. The app must be in the channel.
 *
 * Both get the same Block Kit message. Block limits: header 150 characters,
 * section text 3000, up to 10 fields of 2000 each.
 */

const HEADER_MAX = 150;
const SECTION_MAX = 3000;
const FIELD_MAX = 2000;
const FIELDS_MAX = 10;

/** The Block Kit message, and `text` as the notification and screen-reader fallback. */
export function slackMessage(message: ChatMessage): Record<string, unknown> {
  const heading = `${TONE_MARKS[message.tone]} ${testPrefix(message)}${message.title}`;
  const blocks: Record<string, unknown>[] = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: clip(heading, HEADER_MAX),
        emoji: true,
      },
    },
  ];
  if (message.summary) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: clip(escapeSlack(message.summary), SECTION_MAX),
      },
    });
  }
  if (message.facts.length) {
    blocks.push({
      type: 'section',
      fields: message.facts.slice(0, FIELDS_MAX).map((fact) => ({
        type: 'mrkdwn',
        text: clip(
          `*${escapeSlack(fact.label)}*\n${escapeSlack(fact.value)}`,
          FIELD_MAX,
        ),
      })),
    });
  }
  if (message.link) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `<${slackLinkUrl(message.link)}|${wordsOf(message).open}>`,
      },
    });
  }
  const seconds = Math.floor(Date.parse(message.occurredAt) / 1000);
  const when = Number.isFinite(seconds)
    ? `<!date^${seconds}^{date_short_pretty} ${wordsOf(message).at} {time}|${formatUtc(message.occurredAt)}>`
    : formatUtc(message.occurredAt);
  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `${escapeSlack(message.workspace)} · \`${message.eventType}\` · ${when}`,
      },
    ],
  });
  if (message.test) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `_${wordsOf(message).testNote}_` }],
    });
  }
  return {
    text: clip(
      `${testPrefix(message)}${message.title} (${message.workspace})`,
      SECTION_MAX,
    ),
    blocks,
    unfurl_links: false,
    unfurl_media: false,
  };
}

// ── Incoming webhook ──────────────────────────────────────────────────────

const WEBHOOK_HOSTS = ['hooks.slack.com', 'hooks.slack-gov.com'] as const;
const WEBHOOK_PATH = /^\/services\/([A-Z0-9]+)\/([A-Z0-9]+)\/[A-Za-z0-9]+$/;

function webhookUrl(raw: string): URL {
  const url = providerUrl(raw, WEBHOOK_HOSTS, 'The Slack webhook URL');
  if (!WEBHOOK_PATH.test(url.pathname)) {
    throw new DestinationConfigError(
      'The Slack webhook URL must look like https://hooks.slack.com/services/T…/B…/…',
    );
  }
  url.search = '';
  url.hash = '';
  return url;
}

export const slackWebhookDestination: WebhookDestination = {
  kind: 'slack',
  provider: 'slack',
  fields: [
    field('webhookUrl', 'url', { secret: true, required: true }),
    LANGUAGE_FIELD,
  ],
  signed: false,
  ownUrl: false,
  parse(config) {
    const parsed = parseFields(this.fields, config);
    parsed.credentials.webhookUrl = webhookUrl(
      parsed.credentials.webhookUrl,
    ).toString();
    return parsed;
  },
  describe(config) {
    // Workspace and hook ids are not secret; the last part is the token.
    const url = new URL(config.credentials.webhookUrl);
    const [, , team, hook] = url.pathname.split('/');
    return `${url.origin}/services/${team}/${hook}/…`;
  },
  prepare({ payload, config, userAgent }) {
    const headers = jsonHeaders(userAgent);
    return {
      url: config.credentials.webhookUrl,
      headers,
      body: JSON.stringify(
        slackMessage(chatMessageOf(payload, languageOf(config))),
      ),
      logUrl: this.describe(config),
      logHeaders: headers,
    };
  },
  outcome(result) {
    // Errors are short plain-text reasons: invalid_payload, channel_not_found.
    return statusOutcome(result, providerError('Slack', result.body));
  },
};

// ── App with a bot token ──────────────────────────────────────────────────

export const SLACK_POST_MESSAGE_URL = 'https://slack.com/api/chat.postMessage';
const BOT_TOKEN = /^xoxb-[A-Za-z0-9-]+$/;
/** A channel, private channel, DM or user id (C…, G…, D…, U…), or a channel name with or without `#`. */
const CHANNEL = /^#?[a-z0-9][a-z0-9._-]{0,79}$|^[CDGUW][A-Z0-9]{6,}$/;

/** Slack answers that are worth another try; every other error is not. */
const SLACK_RETRY_ERRORS = new Set([
  'ratelimited',
  'rate_limited',
  'internal_error',
  'fatal_error',
  'service_unavailable',
  'request_timeout',
]);

/**
 * `chat.postMessage` answers 200 with `ok: false` for most errors, so the
 * body decides; 429 and 5xx keep their HTTP meaning.
 */
export function slackApiOutcome(
  result: Parameters<WebhookDestination['outcome']>[0],
): DestinationOutcome {
  if (result.status === null || result.status !== 200) {
    return statusOutcome(
      result,
      providerError('Slack', jsonBody(result).error),
    );
  }
  const body = jsonBody(result);
  if (body.ok === true) {
    return { verdict: 'success', retryAfterMs: null, error: null };
  }
  const reason = typeof body.error === 'string' ? body.error : 'unknown_error';
  return {
    verdict: SLACK_RETRY_ERRORS.has(reason) ? 'retry' : 'permanent',
    retryAfterMs: null,
    error: providerError('Slack', reason),
  };
}

export const slackBotDestination: WebhookDestination = {
  kind: 'slack_bot',
  provider: 'slack',
  fields: [
    field('botToken', 'token', {
      secret: true,
      required: true,
      maxLength: 255,
    }),
    field('channel', 'text', { required: true, maxLength: 81 }),
    LANGUAGE_FIELD,
  ],
  signed: false,
  ownUrl: false,
  parse(config) {
    const parsed = parseFields(this.fields, config);
    if (!BOT_TOKEN.test(parsed.credentials.botToken)) {
      throw new DestinationConfigError(
        'The Slack bot token starts with xoxb- (OAuth & Permissions → Bot User OAuth Token).',
      );
    }
    const channel = String(parsed.settings.channel);
    if (!CHANNEL.test(channel)) {
      throw new DestinationConfigError(
        'The Slack channel is a channel id (C0123ABCD) or a name such as #alerts.',
      );
    }
    parsed.settings.channel = channel;
    return parsed;
  },
  describe(config) {
    return `${SLACK_POST_MESSAGE_URL}?channel=${encodeURIComponent(setting(config, 'channel') ?? '')}`;
  },
  prepare({ payload, config, userAgent }) {
    const headers = jsonHeaders(userAgent);
    return {
      url: SLACK_POST_MESSAGE_URL,
      headers: {
        ...headers,
        authorization: `Bearer ${config.credentials.botToken}`,
      },
      body: JSON.stringify({
        channel: setting(config, 'channel'),
        ...slackMessage(chatMessageOf(payload, languageOf(config))),
      }),
      logUrl: SLACK_POST_MESSAGE_URL,
      logHeaders: headers,
    };
  },
  outcome: slackApiOutcome,
};
