import type { WebhookHttpResult } from '../webhook-http';
import {
  CHAT_LANGUAGES,
  DEFAULT_CHAT_LANGUAGE,
  isChatLanguage,
  type ChatLanguage,
} from './chat-text';
import {
  retryAfterMs,
  verdictOf,
  type ResponseVerdict,
} from '../webhook-retry';

/**
 * Where a webhook sends: a custom endpoint (signed JSON, Standard Webhooks) or
 * a chat app that gets a formatted message. Each kind is one
 * {@link WebhookDestination}; the service and the delivery worker only talk to
 * that contract (registry.ts).
 */
export const DESTINATION_KINDS = [
  'custom',
  'slack',
  'slack_bot',
  'teams',
  'telegram',
  'discord',
] as const;
export type DestinationKind = (typeof DESTINATION_KINDS)[number];

/** The app a kind sends to; Slack has two ways in. */
export const DESTINATION_PROVIDERS = [
  'custom',
  'slack',
  'microsoft_teams',
  'telegram',
  'discord',
] as const;
export type DestinationProvider = (typeof DESTINATION_PROVIDERS)[number];

export const DESTINATION_FIELD_TYPES = [
  'url',
  'token',
  'text',
  'boolean',
  'choice',
] as const;
export type DestinationFieldType = (typeof DESTINATION_FIELD_TYPES)[number];

/** One thing a person fills in; the web app labels it by `<kind>.<key>`. */
export interface DestinationField {
  key: string;
  type: DestinationFieldType;
  /** Kept encrypted and never shown again, only a preview of its end. */
  secret: boolean;
  required: boolean;
  maxLength: number;
  /** A `choice` field's values, the first the default; empty otherwise. */
  options: readonly string[];
}

/** Non-secret settings (a chat id, a thread), stored and shown as they are. */
export type DestinationSettings = Record<string, string | boolean>;
/** Secret values (a bot token, a URL with a token in it), stored encrypted. */
export type DestinationCredentials = Record<string, string>;

export interface DestinationConfig {
  settings: DestinationSettings;
  credentials: DestinationCredentials;
}

export const EMPTY_CONFIG: DestinationConfig = {
  settings: {},
  credentials: {},
};

/** One request, ready to send, and what of it the delivery log may keep. */
export interface PreparedRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
  /** The URL without any token in it. */
  logUrl: string;
  /** The headers without signature or authorization. */
  logHeaders: Record<string, string>;
}

export interface PrepareInput {
  /** The delivery's payload: the v1 envelope. */
  payload: Record<string, unknown>;
  config: DestinationConfig;
  /** The endpoint's `url` column: the target of a custom webhook. */
  endpointUrl: string;
  /** The `webhook-id`: the event's id, the same for every try. */
  messageId: string;
  /** Decrypted signing secrets; empty for kinds that are not signed. */
  secrets: string[];
  at: Date;
  userAgent: string;
}

/** What a response means for the delivery, in the destination's own terms. */
export interface DestinationOutcome {
  verdict: ResponseVerdict;
  retryAfterMs: number | null;
  /** Why it failed, as the app said it (`Slack: channel_not_found`). */
  error: string | null;
}

export interface WebhookDestination {
  readonly kind: DestinationKind;
  readonly provider: DestinationProvider;
  readonly fields: readonly DestinationField[];
  /** Signed with the endpoint's `whsec_` secret (custom endpoints only). */
  readonly signed: boolean;
  /**
   * Sends to a URL the person gives (`url`), checked against the operator's
   * target policy, so possibly a private address. Otherwise it sends to its
   * app's own hosts, on the internet, as its settings and credentials say.
   */
  readonly ownUrl: boolean;
  /**
   * Checks what a person filled in and returns it normalised; throws
   * {@link DestinationConfigError} with a message for them.
   */
  parse(config: DestinationConfig): DestinationConfig;
  /** Where it sends, with nothing secret in it: lists, activity, logs. */
  describe(config: DestinationConfig): string;
  prepare(input: PrepareInput): PreparedRequest;
  outcome(result: WebhookHttpResult): DestinationOutcome;
}

/** A configuration a person must fix; the service answers 400 with it. */
export class DestinationConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DestinationConfigError';
  }
}

export const field = (
  key: string,
  type: DestinationFieldType,
  options: {
    secret?: boolean;
    required?: boolean;
    maxLength?: number;
    options?: readonly string[];
  } = {},
): DestinationField => ({
  key,
  type,
  secret: options.secret ?? false,
  required: options.required ?? false,
  maxLength: options.maxLength ?? (type === 'url' ? 2048 : 256),
  options: options.options ?? [],
});

/** The language a chat message is written in; every chat kind has it. */
export const LANGUAGE_FIELD = field('language', 'choice', {
  options: CHAT_LANGUAGES,
  maxLength: 8,
});

/** A configuration's language, or the default when none is set. */
export function languageOf(config: DestinationConfig): ChatLanguage {
  const value = config.settings.language;
  return isChatLanguage(value) ? value : DEFAULT_CHAT_LANGUAGE;
}

/**
 * The fields of a configuration, checked against their declarations: text
 * trimmed, empty optional fields dropped, unknown keys dropped, required ones
 * present, nothing too long, booleans boolean.
 */
export function parseFields(
  fields: readonly DestinationField[],
  config: DestinationConfig,
): DestinationConfig {
  const out: DestinationConfig = { settings: {}, credentials: {} };
  for (const spec of fields) {
    const source = spec.secret ? config.credentials : config.settings;
    const raw = source?.[spec.key];
    if (spec.type === 'boolean') {
      if (raw === undefined || raw === null || raw === '') continue;
      if (typeof raw !== 'boolean') {
        throw new DestinationConfigError(`${spec.key} must be true or false.`);
      }
      out.settings[spec.key] = raw;
      continue;
    }
    if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      throw new DestinationConfigError(`${spec.key} must be text.`);
    }
    const value = (raw ?? '').trim();
    if (!value) {
      if (spec.required) {
        throw new DestinationConfigError(`${spec.key} is required.`);
      }
      continue;
    }
    if (value.length > spec.maxLength) {
      throw new DestinationConfigError(
        `${spec.key} must be at most ${spec.maxLength} characters.`,
      );
    }
    if (spec.type === 'choice' && !spec.options.includes(value)) {
      throw new DestinationConfigError(
        `${spec.key} must be one of ${spec.options.join(', ')}.`,
      );
    }
    if (spec.secret) out.credentials[spec.key] = value;
    else out.settings[spec.key] = value;
  }
  return out;
}

/** A setting as text, or null when it is not set. */
export function setting(config: DestinationConfig, key: string): string | null {
  const value = config.settings[key];
  return typeof value === 'string' && value ? value : null;
}

/**
 * An https URL on one of a provider's hosts (exactly, or a subdomain of one
 * given as `.suffix`). Pins where a chat kind can send: it cannot be turned
 * into a request to anywhere else.
 */
export function providerUrl(
  raw: string,
  hosts: readonly string[],
  label: string,
): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new DestinationConfigError(`${label} is not a valid URL.`);
  }
  const host = url.hostname.toLowerCase();
  const allowed = hosts.some((entry) =>
    entry.startsWith('.') ? host.endsWith(entry) : host === entry,
  );
  if (url.protocol !== 'https:' || !allowed || url.username || url.password) {
    throw new DestinationConfigError(
      `${label} must be an https URL on ${hosts.map((h) => (h.startsWith('.') ? `*${h}` : h)).join(', ')}.`,
    );
  }
  if (url.port && url.port !== '443') {
    throw new DestinationConfigError(`${label} must not name another port.`);
  }
  return url;
}

/** The answer as JSON, if it is JSON. */
export function jsonBody(result: WebhookHttpResult): Record<string, unknown> {
  if (!result.body) return {};
  try {
    const parsed: unknown = JSON.parse(result.body);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The plain HTTP reading (webhook-retry.ts), for apps that answer with status codes. */
export function statusOutcome(
  result: WebhookHttpResult,
  error: string | null = null,
): DestinationOutcome {
  const verdict = verdictOf(result.status);
  return {
    verdict,
    retryAfterMs: retryAfterMs(result.headers['retry-after']),
    error: verdict === 'success' ? null : (error ?? result.error),
  };
}

/** JSON over HTTPS, the way every chat app takes it. */
export function jsonHeaders(userAgent: string): Record<string, string> {
  return {
    'content-type': 'application/json; charset=utf-8',
    'user-agent': userAgent,
  };
}

/** A short reason from the app, for the delivery log. */
export function providerError(
  provider: string,
  reason: unknown,
): string | null {
  return typeof reason === 'string' && reason.trim()
    ? `${provider}: ${reason.trim().slice(0, 300)}`
    : null;
}
