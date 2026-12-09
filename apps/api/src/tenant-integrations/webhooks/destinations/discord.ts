import {
  chatMessageOf,
  testPrefix,
  wordsOf,
  type ChatMessage,
  type ChatTone,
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
  type WebhookDestination,
} from './destination';
import { clip, escapeDiscord } from './message-text';

/**
 * Discord through a channel webhook (discord.com/developers/docs, Execute
 * Webhook). The URL carries the webhook's token and is bound to its channel;
 * a thread (or a forum post) of that channel is picked with its id.
 *
 * The message is one embed, mentions switched off. Embed limits: title 256,
 * description 4096, 25 fields (name 256, value 1024), footer 2048, all text
 * together 6000. A 404 means the webhook was deleted: Discord asks not to
 * try it again, so it disables the endpoint (as a 410 does).
 */

const WEBHOOK_HOSTS = [
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
] as const;
const WEBHOOK_PATH =
  /^\/api(?:\/v\d+)?\/webhooks\/(\d{17,20})\/[A-Za-z0-9_-]{30,100}$/;
const SNOWFLAKE = /^\d{17,20}$/;

const TONE_COLORS: Readonly<Record<ChatTone, number>> = {
  critical: 0xd92d20,
  warning: 0xf79009,
  success: 0x17b26a,
  info: 0x2e90fa,
};

const LIMITS = {
  title: 256,
  description: 4096,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
  total: 6000,
} as const;
/** Values this short sit side by side. */
const INLINE_MAX = 40;

interface Embed {
  title: string;
  url?: string;
  description?: string;
  color: number;
  fields: { name: string; value: string; inline: boolean }[];
  footer: { text: string };
  timestamp?: string;
}

const embedSize = (embed: Embed) =>
  embed.title.length +
  (embed.description?.length ?? 0) +
  embed.footer.text.length +
  embed.fields.reduce((sum, f) => sum + f.name.length + f.value.length, 0);

export function discordEmbed(message: ChatMessage): Embed {
  const description = [
    message.summary ? escapeDiscord(message.summary) : null,
    message.test ? `*${wordsOf(message).testNote}*` : null,
  ]
    .filter(Boolean)
    .join('\n\n');
  const at = new Date(message.occurredAt);
  const embed: Embed = {
    title: clip(`${testPrefix(message)}${message.title}`, LIMITS.title),
    color: TONE_COLORS[message.tone],
    fields: message.facts.slice(0, LIMITS.fields).map((fact) => ({
      name: clip(fact.label, LIMITS.fieldName),
      value: clip(escapeDiscord(fact.value), LIMITS.fieldValue),
      inline: fact.value.length <= INLINE_MAX,
    })),
    footer: {
      text: clip(`${message.workspace} · ${message.eventType}`, LIMITS.footer),
    },
  };
  if (message.link) embed.url = message.link;
  if (description) embed.description = clip(description, LIMITS.description);
  if (!Number.isNaN(at.getTime())) embed.timestamp = at.toISOString();
  while (embedSize(embed) > LIMITS.total && embed.fields.length) {
    embed.fields.pop();
  }
  return embed;
}

export const discordDestination: WebhookDestination = {
  kind: 'discord',
  provider: 'discord',
  fields: [
    field('webhookUrl', 'url', { secret: true, required: true }),
    field('threadId', 'text', { maxLength: 20 }),
    field('username', 'text', { maxLength: 80 }),
    LANGUAGE_FIELD,
  ],
  signed: false,
  ownUrl: false,
  parse(config) {
    const parsed = parseFields(this.fields, config);
    const url = providerUrl(
      parsed.credentials.webhookUrl,
      WEBHOOK_HOSTS,
      'The Discord webhook URL',
    );
    if (!WEBHOOK_PATH.test(url.pathname)) {
      throw new DestinationConfigError(
        'The Discord webhook URL must look like https://discord.com/api/webhooks/<id>/<token>.',
      );
    }
    // A thread goes in its own field; nothing else is kept from the query.
    url.search = '';
    url.hash = '';
    parsed.credentials.webhookUrl = url.toString();
    const thread = setting(parsed, 'threadId');
    if (thread !== null && !SNOWFLAKE.test(thread)) {
      throw new DestinationConfigError(
        'The Discord thread id is a number of 17 to 20 digits.',
      );
    }
    const username = setting(parsed, 'username');
    if (username !== null && /discord|clyde/i.test(username)) {
      throw new DestinationConfigError(
        'Discord refuses names containing "discord" or "clyde".',
      );
    }
    return parsed;
  },
  describe(config) {
    const url = new URL(config.credentials.webhookUrl);
    const id = WEBHOOK_PATH.exec(url.pathname)?.[1] ?? '';
    const thread = setting(config, 'threadId');
    return `${url.origin}/api/webhooks/${id}/…${thread ? `?thread_id=${thread}` : ''}`;
  },
  prepare({ payload, config, userAgent }) {
    const headers = jsonHeaders(userAgent);
    const url = new URL(config.credentials.webhookUrl);
    const thread = setting(config, 'threadId');
    if (thread) url.searchParams.set('thread_id', thread);
    return {
      url: url.toString(),
      headers,
      body: JSON.stringify({
        username: setting(config, 'username') ?? 'Classifyre',
        allowed_mentions: { parse: [] },
        embeds: [discordEmbed(chatMessageOf(payload, languageOf(config)))],
      }),
      logUrl: this.describe(config),
      logHeaders: headers,
    };
  },
  outcome(result) {
    const outcome = statusOutcome(
      result,
      providerError('Discord', jsonBody(result).message),
    );
    return result.status === 404 ? { ...outcome, verdict: 'gone' } : outcome;
  },
};
