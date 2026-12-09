import { customDestination } from './custom';
import {
  DESTINATION_KINDS,
  DestinationConfigError,
  type DestinationConfig,
  type DestinationKind,
  type WebhookDestination,
} from './destination';
import { discordDestination } from './discord';
import { slackBotDestination, slackWebhookDestination } from './slack';
import { teamsDestination } from './teams';
import { telegramDestination } from './telegram';

/** Every kind of destination, in the order the web app offers them. */
export const DESTINATIONS: Readonly<
  Record<DestinationKind, WebhookDestination>
> = {
  custom: customDestination,
  slack: slackWebhookDestination,
  slack_bot: slackBotDestination,
  teams: teamsDestination,
  telegram: telegramDestination,
  discord: discordDestination,
};

export function isDestinationKind(value: unknown): value is DestinationKind {
  return (
    typeof value === 'string' &&
    (DESTINATION_KINDS as readonly string[]).includes(value)
  );
}

/** The destination of a stored kind; an unknown one is a custom endpoint. */
export function destinationFor(kind: string): WebhookDestination {
  return isDestinationKind(kind) ? DESTINATIONS[kind] : customDestination;
}

export function destinationKind(value: unknown): DestinationKind {
  if (value === undefined || value === null) return 'custom';
  if (!isDestinationKind(value)) {
    throw new DestinationConfigError(
      `kind must be one of ${DESTINATION_KINDS.join(', ')}.`,
    );
  }
  return value;
}

const asRecord = (value: unknown, name: string): Record<string, unknown> => {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new DestinationConfigError(`${name} must be an object.`);
  }
  return value as Record<string, unknown>;
};

/**
 * A change to a stored configuration. Settings are sent whole; a secret left
 * out (or empty) keeps its stored value, since a secret is never shown again
 * and so cannot be sent back.
 */
export function mergeConfig(
  current: DestinationConfig,
  change: { settings?: unknown; credentials?: unknown },
): DestinationConfig {
  const settings =
    change.settings === undefined
      ? current.settings
      : (asRecord(
          change.settings,
          'settings',
        ) as DestinationConfig['settings']);
  const credentials = { ...current.credentials };
  for (const [key, value] of Object.entries(
    asRecord(change.credentials, 'credentials'),
  )) {
    if (typeof value === 'string' && value.trim()) credentials[key] = value;
    else if (value !== undefined && value !== null && value !== '') {
      throw new DestinationConfigError(`${key} must be text.`);
    }
  }
  return { settings, credentials };
}

/** A configuration as first sent: settings and secrets, checked for shape. */
export function initialConfig(input: {
  settings?: unknown;
  credentials?: unknown;
}): DestinationConfig {
  return {
    settings: asRecord(
      input.settings,
      'settings',
    ) as DestinationConfig['settings'],
    credentials: asRecord(
      input.credentials,
      'credentials',
    ) as DestinationConfig['credentials'],
  };
}

/** What a stored secret looks like on screen: its last four characters. */
export function credentialPreview(value: string): string {
  return value.length > 8 ? `…${value.slice(-4)}` : '…';
}
