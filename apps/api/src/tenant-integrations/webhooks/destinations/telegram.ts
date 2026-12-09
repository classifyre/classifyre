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
  setting,
  statusOutcome,
  type DestinationOutcome,
  type WebhookDestination,
} from './destination';
import type { WebhookHttpResult } from '../webhook-http';
import { clip, escapeHtml, formatUtc } from './message-text';

/**
 * Telegram through a bot (core.telegram.org/bots/api): the bot's token, and
 * the chat it posts to: a group, supergroup or channel id (`-100…`) or a
 * public channel's `@username`. The bot must be a member (an admin in a
 * channel). A forum topic is picked with its thread id.
 *
 * The message is `sendMessage` text in HTML mode, at most 4096 characters.
 */

export const TELEGRAM_API = 'https://api.telegram.org';
/** `123456789:AA…`: the bot's id, a colon, its secret. */
const BOT_TOKEN = /^(\d{5,16}):[A-Za-z0-9_-]{30,64}$/;
const CHAT_ID = /^-?\d{1,20}$|^@[A-Za-z][A-Za-z0-9_]{3,31}$/;
const THREAD_ID = /^\d{1,12}$/;
export const TELEGRAM_TEXT_MAX = 4096;

/**
 * The HTML text. Facts are dropped from the end, then the summary cut,
 * until it fits; every value is escaped, so nothing someone typed becomes a
 * tag or a link.
 */
export function telegramText(message: ChatMessage): string {
  const render = (facts: ChatMessage['facts'], summary: string | null) => {
    const lines = [
      `${TONE_MARKS[message.tone]} <b>${testPrefix(message)}${escapeHtml(message.title)}</b>`,
    ];
    if (summary) lines.push(escapeHtml(summary));
    if (facts.length) {
      lines.push(
        '',
        ...facts.map(
          (fact) =>
            `<b>${escapeHtml(fact.label)}:</b> ${escapeHtml(fact.value)}`,
        ),
      );
    }
    lines.push('');
    if (message.link) {
      lines.push(
        `<a href="${escapeHtml(message.link)}">${wordsOf(message).open}</a>`,
      );
    }
    lines.push(
      `<i>${escapeHtml(message.workspace)} · ${escapeHtml(message.eventType)} · ${formatUtc(message.occurredAt)}</i>`,
    );
    if (message.test) lines.push(`<i>${wordsOf(message).testNote}</i>`);
    return lines.join('\n');
  };

  let facts = message.facts;
  let summary = message.summary;
  let text = render(facts, summary);
  while (text.length > TELEGRAM_TEXT_MAX && facts.length) {
    facts = facts.slice(0, -1);
    text = render(facts, summary);
  }
  if (text.length > TELEGRAM_TEXT_MAX && summary) {
    summary = clip(
      summary,
      Math.max(0, summary.length - (text.length - TELEGRAM_TEXT_MAX)),
    );
    text = render(facts, summary);
  }
  return text;
}

/** `bot123456789:…`: the bot's id stays readable, its secret does not. */
function loggedMethodUrl(token: string): string {
  const botId = BOT_TOKEN.exec(token)?.[1] ?? '';
  return `${TELEGRAM_API}/bot${botId}:…/sendMessage`;
}

/**
 * Telegram answers JSON with `ok`, and on errors `description` and, after
 * flood control, `parameters.retry_after` in seconds. A group that became a
 * supergroup has a new id: the error names it.
 */
export function telegramOutcome(result: WebhookHttpResult): DestinationOutcome {
  const body = jsonBody(result);
  const delivered =
    result.status !== null && result.status >= 200 && result.status < 300;
  if (delivered && body.ok !== false) {
    return { verdict: 'success', retryAfterMs: null, error: null };
  }
  const parameters =
    typeof body.parameters === 'object' && body.parameters !== null
      ? (body.parameters as Record<string, unknown>)
      : {};
  const description =
    typeof body.description === 'string' ? body.description : null;
  const migrated = parameters.migrate_to_chat_id;
  const reason =
    typeof migrated === 'number' || typeof migrated === 'string'
      ? `${description ?? 'the group was upgraded'}; set the chat id to ${migrated}`
      : description;
  const error = providerError('Telegram', reason) ?? 'Telegram: not sent';
  const retryAfter = Number(parameters.retry_after);
  const waitMs =
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null;
  // A 2xx that says ok: false was not sent: only flood control is worth retrying.
  const outcome: DestinationOutcome = delivered
    ? {
        verdict: waitMs === null ? 'permanent' : 'retry',
        retryAfterMs: null,
        error,
      }
    : statusOutcome(result, error);
  return waitMs === null ? outcome : { ...outcome, retryAfterMs: waitMs };
}

export const telegramDestination: WebhookDestination = {
  kind: 'telegram',
  provider: 'telegram',
  fields: [
    field('botToken', 'token', {
      secret: true,
      required: true,
      maxLength: 100,
    }),
    field('chatId', 'text', { required: true, maxLength: 33 }),
    field('messageThreadId', 'text', { maxLength: 12 }),
    field('silent', 'boolean'),
    LANGUAGE_FIELD,
  ],
  signed: false,
  ownUrl: false,
  parse(config) {
    const parsed = parseFields(this.fields, config);
    if (!BOT_TOKEN.test(parsed.credentials.botToken)) {
      throw new DestinationConfigError(
        'The Telegram bot token looks like 123456789:AA… (from @BotFather).',
      );
    }
    if (!CHAT_ID.test(String(parsed.settings.chatId))) {
      throw new DestinationConfigError(
        'The Telegram chat id is a number such as -1001234567890, or @channelname.',
      );
    }
    const thread = setting(parsed, 'messageThreadId');
    if (thread !== null && !THREAD_ID.test(thread)) {
      throw new DestinationConfigError(
        'The Telegram topic (message thread id) is a number.',
      );
    }
    return parsed;
  },
  describe(config) {
    // Chat ids (-100…, @name) and topic ids are safe in a query as they are.
    const thread = setting(config, 'messageThreadId');
    const query = `chat_id=${setting(config, 'chatId') ?? ''}${thread ? `&message_thread_id=${thread}` : ''}`;
    return `${loggedMethodUrl(config.credentials.botToken)}?${query}`;
  },
  prepare({ payload, config, userAgent }) {
    const headers = jsonHeaders(userAgent);
    const thread = setting(config, 'messageThreadId');
    const body: Record<string, unknown> = {
      chat_id: setting(config, 'chatId'),
      text: telegramText(chatMessageOf(payload, languageOf(config))),
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    };
    if (thread) body.message_thread_id = Number(thread);
    if (config.settings.silent === true) body.disable_notification = true;
    return {
      url: `${TELEGRAM_API}/bot${config.credentials.botToken}/sendMessage`,
      headers,
      body: JSON.stringify(body),
      logUrl: loggedMethodUrl(config.credentials.botToken),
      logHeaders: headers,
    };
  },
  outcome: telegramOutcome,
};
