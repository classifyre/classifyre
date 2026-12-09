import type { WebhookHttpResult } from '../webhook-http';
import type {
  DestinationConfig,
  DestinationKind,
  PrepareInput,
} from './destination';

/**
 * Shared by the destination specs; made-up values in each app's format. The
 * Slack ones are put together from parts, so secret scanners (GitHub push
 * protection) do not take them for real tokens.
 */

const FAKE_TOKEN = 'abcdefghijklmnopqrstuvwx';
export const SLACK_WEBHOOK_URL = [
  'https://hooks.slack.com/services',
  'T0001ABCD',
  'B0002EFGH',
  FAKE_TOKEN,
].join('/');
export const SLACK_BOT_TOKEN = [
  'xoxb',
  '1111111111',
  '2222222222',
  FAKE_TOKEN,
].join('-');
export const TEAMS_WORKFLOW_URL =
  'https://prod-12.westeurope.logic.azure.com:443/workflows/0a1b2c3d/triggers/manual/paths/invoke?api-version=2016-06-01&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0&sig=SiGnAtUrEsEcReTvAlUe1234567890';
export const TELEGRAM_BOT_TOKEN =
  '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0';
export const DISCORD_WEBHOOK_URL =
  'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcdefghijklmnopqrstuv';

/** A valid configuration of every kind, as a person would enter it. */
export const VALID_CONFIGS: Readonly<
  Record<DestinationKind, DestinationConfig>
> = {
  custom: { settings: {}, credentials: {} },
  slack: { settings: {}, credentials: { webhookUrl: SLACK_WEBHOOK_URL } },
  slack_bot: {
    settings: { channel: '#data-alerts' },
    credentials: { botToken: SLACK_BOT_TOKEN },
  },
  teams: { settings: {}, credentials: { workflowUrl: TEAMS_WORKFLOW_URL } },
  telegram: {
    settings: { chatId: '-1001234567890', messageThreadId: '42', silent: true },
    credentials: { botToken: TELEGRAM_BOT_TOKEN },
  },
  discord: {
    settings: { threadId: '987654321098765432', username: 'Data alerts' },
    credentials: { webhookUrl: DISCORD_WEBHOOK_URL },
  },
};

export function envelope(
  patch: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'evt_1',
    type: 'scan.failed',
    timestamp: '2026-12-09T14:03:27.512Z',
    version: 'v1',
    workspace: { id: 'ws-1', slug: 'finance', name: 'Finance' },
    actor: { kind: 'system', id: null },
    subject: {
      type: 'scan',
      id: 'run-1',
      name: 'Finance share',
      url: 'https://classifyre.example.com/finance/sources/src-1',
    },
    data: {
      sourceId: '4b1d7c55-0a7e-4c3a-9a50-1f0c2b7e9d11',
      sourceName: 'Finance share',
      severity: 'HIGH',
      title: 'Scan failed: Finance share',
      message: 'Connection refused by the server.',
    },
    ...patch,
  };
}

export function prepareInput(
  config: DestinationConfig,
  patch: Partial<PrepareInput> = {},
): PrepareInput {
  return {
    payload: envelope(),
    config,
    endpointUrl: 'https://hooks.example.com/classifyre',
    messageId: 'evt_1',
    secrets: [],
    at: new Date('2026-12-09T14:03:30Z'),
    userAgent: 'Classifyre-Webhooks/test',
    ...patch,
  };
}

export function httpResult(
  patch: Partial<WebhookHttpResult> = {},
): WebhookHttpResult {
  return {
    status: 200,
    headers: {},
    body: null,
    durationMs: 10,
    error: null,
    blocked: false,
    ...patch,
  };
}
