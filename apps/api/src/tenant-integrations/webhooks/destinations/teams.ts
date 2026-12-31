import {
  chatMessageOf,
  testPrefix,
  wordsOf,
  type ChatMessage,
  type ChatTone,
} from './chat-message';
import {
  field,
  LANGUAGE_FIELD,
  languageOf,
  jsonBody,
  jsonHeaders,
  parseFields,
  providerError,
  providerUrl,
  statusOutcome,
  type WebhookDestination,
} from './destination';
import { clip } from './message-text';

/**
 * Microsoft Teams through a Workflows webhook (Power Automate, "When a Teams
 * webhook request is received"): the replacement for the Office 365
 * connectors retired in 2026. The workflow chooses the team and channel or
 * chat; its URL carries the `sig` that authorises a post, so it is a secret.
 * The trigger must allow "Anyone": Classifyre sends no Microsoft token.
 *
 * The message is an Adaptive Card (1.4, what Teams renders everywhere), at
 * most 28 KB.
 */

/** Workflow trigger hosts: Logic Apps and the Power Platform, commercial and US government. */
const WORKFLOW_HOSTS = [
  '.logic.azure.com',
  '.logic.azure.us',
  '.api.powerplatform.com',
  '.api.powerplatform.us',
] as const;

const TONE_STYLES: Readonly<Record<ChatTone, string>> = {
  critical: 'attention',
  warning: 'warning',
  success: 'good',
  info: 'accent',
};

const FACT_VALUE_MAX = 1000;

/** An ISO time Adaptive Card date functions take: no fraction of a second. */
function cardTime(iso: string): string | null {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? null
    : at.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * The most a Teams message may weigh (the Workflows trigger takes 28 KB);
 * a margin is left for what Teams adds around the card.
 */
export const TEAMS_MAX_BYTES = 27 * 1024;

const weight = (card: Record<string, unknown>): number =>
  Buffer.byteLength(JSON.stringify(card), 'utf8');

/**
 * The card for a message, within {@link TEAMS_MAX_BYTES}: facts are dropped
 * from the end first, then the summary is cut.
 */
export function teamsCard(message: ChatMessage): Record<string, unknown> {
  let fitted = message;
  let card = renderCard(fitted);
  while (weight(card) > TEAMS_MAX_BYTES && fitted.facts.length) {
    fitted = { ...fitted, facts: fitted.facts.slice(0, -1) };
    card = renderCard(fitted);
  }
  const summary = fitted.summary;
  if (weight(card) <= TEAMS_MAX_BYTES || !summary) return card;
  // The longest summary that fits, in characters (some weigh several bytes).
  const withSummary = (chars: number) =>
    renderCard({ ...fitted, summary: chars ? clip(summary, chars) : null });
  let low = 0;
  let high = [...summary].length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (weight(withSummary(middle)) <= TEAMS_MAX_BYTES) low = middle;
    else high = middle - 1;
  }
  return withSummary(low);
}

function renderCard(message: ChatMessage): Record<string, unknown> {
  const time = cardTime(message.occurredAt);
  const body: Record<string, unknown>[] = [
    {
      type: 'Container',
      style: TONE_STYLES[message.tone],
      bleed: true,
      items: [
        {
          type: 'TextBlock',
          text: `${testPrefix(message)}${message.title}`,
          weight: 'Bolder',
          size: 'Medium',
          wrap: true,
        },
      ],
    },
  ];
  if (message.summary) {
    body.push({ type: 'TextBlock', text: message.summary, wrap: true });
  }
  if (message.facts.length) {
    body.push({
      type: 'FactSet',
      facts: message.facts.map((fact) => ({
        title: fact.label,
        value: clip(fact.value, FACT_VALUE_MAX),
      })),
    });
  }
  body.push({
    type: 'TextBlock',
    text: [
      message.workspace,
      message.eventType,
      time ? `{{DATE(${time}, SHORT)}} {{TIME(${time})}}` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    isSubtle: true,
    size: 'Small',
    wrap: true,
  });
  if (message.test) {
    body.push({
      type: 'TextBlock',
      text: wordsOf(message).testNote,
      isSubtle: true,
      size: 'Small',
      wrap: true,
    });
  }
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          msteams: { width: 'Full' },
          body,
          actions: message.link
            ? [
                {
                  type: 'Action.OpenUrl',
                  title: wordsOf(message).open,
                  url: message.link,
                },
              ]
            : [],
        },
      },
    ],
  };
}

export const teamsDestination: WebhookDestination = {
  kind: 'teams',
  provider: 'microsoft_teams',
  fields: [
    field('workflowUrl', 'url', { secret: true, required: true }),
    LANGUAGE_FIELD,
  ],
  signed: false,
  ownUrl: false,
  parse(config) {
    const parsed = parseFields(this.fields, config);
    const url = providerUrl(
      parsed.credentials.workflowUrl,
      WORKFLOW_HOSTS,
      'The Teams workflow URL',
    );
    url.hash = '';
    parsed.credentials.workflowUrl = url.toString();
    return parsed;
  },
  describe(config) {
    // The path names the workflow; the query carries its signature.
    return `${new URL(config.credentials.workflowUrl).origin}/…`;
  },
  prepare({ payload, config, userAgent }) {
    const headers = jsonHeaders(userAgent);
    return {
      url: config.credentials.workflowUrl,
      headers,
      body: JSON.stringify(
        teamsCard(chatMessageOf(payload, languageOf(config))),
      ),
      logUrl: this.describe(config),
      logHeaders: headers,
    };
  },
  outcome(result) {
    const body = jsonBody(result);
    const error =
      typeof body.error === 'object' && body.error !== null
        ? (body.error as Record<string, unknown>).message
        : body.message;
    return statusOutcome(result, providerError('Teams', error));
  },
};
