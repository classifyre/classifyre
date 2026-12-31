import {
  CHAT_TEXT,
  DEFAULT_CHAT_LANGUAGE,
  eventTitle,
  type ChatLanguage,
  type ChatText,
} from './chat-text';
import { clip, formatDuration, humanize } from './message-text';

/**
 * A webhook event as people read it in a chat: one model built from the
 * delivery's payload (the v1 envelope, webhook-envelope.ts), which every chat
 * destination renders in its own markup. The payload is what was stored for
 * the delivery, so a resend or a replay reads the same message.
 */

/** How urgent it looks: the colour bar, the card style, the leading mark. */
export type ChatTone = 'critical' | 'warning' | 'success' | 'info';

export interface ChatFact {
  label: string;
  value: string;
}

export interface ChatMessage {
  /** `Scan failed: Finance share`. */
  title: string;
  /** What happened in a sentence, when the event says (its message, an error). */
  summary: string | null;
  /** `scan.failed`. */
  eventType: string;
  tone: ChatTone;
  facts: ChatFact[];
  /** Opens the subject in the app; absolute links only (a chat has no base). */
  link: string | null;
  workspace: string;
  /** When it happened (ISO 8601). */
  occurredAt: string;
  /** "Send test event": example data, nothing happened. */
  test: boolean;
  /** The words Classifyre adds (labels, the link, the test note). */
  language: ChatLanguage;
}

/** Most facts one message lists: enough to act on, short enough to read. */
export const MAX_FACTS = 10;
const MAX_TITLE = 250;
const MAX_FACT_VALUE = 300;
/** A list may be longer: every name counts, and no chat app takes less. */
const MAX_LIST_VALUE = 900;
const MAX_SUMMARY = 1000;

const SEVERITY_TONES: Readonly<Record<string, ChatTone>> = {
  CRITICAL: 'critical',
  HIGH: 'critical',
  MEDIUM: 'warning',
  LOW: 'info',
  INFO: 'info',
};

const CRITICAL_ACTIONS = /(failed|failing|spike)$/;
const WARNING_ACTIONS =
  /(denied|declined|revoked|blocked|deleted|purged|stopped|escalated|withdrawn|changes_requested)$/;
const SUCCESS_ACTIONS =
  /(completed|recovered|approved|delivered|first_scan|published|closed)$/;

/** What a Data Product's health or certification became. */
const STATE_TONES: Readonly<Record<string, ChatTone>> = {
  healthy: 'success',
  degraded: 'warning',
  blocked: 'critical',
  unavailable: 'critical',
  active: 'success',
  suspended: 'warning',
};

/** The event's own severity first; otherwise what its action suggests. */
export function toneOf(
  type: string,
  severity: unknown,
  state?: unknown,
): ChatTone {
  if (
    typeof state === 'string' &&
    /(health|certification)_changed$/.test(type)
  ) {
    const tone = STATE_TONES[state];
    if (tone) return tone;
  }
  // Over is over, however bad it was.
  if (/\.(closed|recovered)$/.test(type)) return 'success';
  if (typeof severity === 'string') {
    const tone = SEVERITY_TONES[severity.toUpperCase()];
    if (tone) return tone;
  }
  if (CRITICAL_ACTIONS.test(type)) return 'critical';
  if (WARNING_ACTIONS.test(type)) return 'warning';
  if (SUCCESS_ACTIONS.test(type)) return 'success';
  return 'info';
}

/** Data keys shown elsewhere in the message, or of no use to a reader. */
const SKIPPED_KEYS = new Set([
  'title',
  'message',
  'error',
  'severity',
  'operation',
  'notificationEvent',
  'resources',
  'slug',
  'ruleKey',
  'by',
  'warning',
  // Then nobody is named as having done it.
  'automatic',
]);

/** `user:<id>`, `group:<id>`: a reference, not a name. */
const REFERENCE = /^(user|group|agent|system):/;

/** Whether `dataFacts` lists a data key at all (ids and the above are left out). */
export function isFactKey(key: string): boolean {
  return !SKIPPED_KEYS.has(key) && key !== 'id' && !/Ids?$/.test(key);
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** A scalar for people: numbers grouped, `…Ms` as a duration, codes as words. */
function scalar(key: string, value: unknown, words: ChatText): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || REFERENCE.test(trimmed)) return null;
    // SCHEDULED, COMPLETED: codes, shown as words.
    return /^[A-Z][A-Z0-9_]+$/.test(trimmed) ? humanize(trimmed) : trimmed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return /Ms$/.test(key)
      ? formatDuration(value)
      : value.toLocaleString(words.locale);
  }
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  return null;
}

/** `{ field, from, to }` → `status: Pending → Approved`. */
function change(entry: Json, words: ChatText): string | null {
  const field = text(entry.field);
  if (!field) return null;
  const from = scalar('', entry.from, words) ?? '–';
  const to = scalar('', entry.to, words) ?? '–';
  return `${field}: ${from} → ${to}`;
}

/** What names an object in a list: a table's SQL name, a title, a name. */
function nameOf(entry: Json): string | null {
  return text(entry.sqlName) ?? text(entry.name) ?? text(entry.title);
}

function listValue(
  key: string,
  items: unknown[],
  words: ChatText,
): string | null {
  if (!items.length) return null;
  const parts = items
    .map((item) => {
      if (isObject(item))
        return key === 'changes' ? change(item, words) : nameOf(item);
      return scalar(key, item, words);
    })
    .filter((part): part is string => part !== null);
  if (!parts.length) return words.items(items.length);
  return wholeNames(parts, key === 'changes' ? '; ' : ', ');
}

/** The names that fit, each in full, and how many more there are. */
function wholeNames(names: string[], separator: string): string {
  const all = names.join(separator);
  if ([...all].length <= MAX_LIST_VALUE) return all;
  const kept: string[] = [];
  let length = 0;
  for (const name of names) {
    const one = clip(name, MAX_FACT_VALUE);
    length += [...one].length + separator.length;
    if (length > MAX_LIST_VALUE - 10) break;
    kept.push(one);
  }
  return `${kept.join(separator)} … +${names.length - kept.length}`;
}

/** Why a Data Product's health changed: the tables, and the rule each fails. */
function healthCauses(data: Json): string | null {
  const causes = isObject(data.summary) ? data.summary.causes : null;
  if (!Array.isArray(causes)) return null;
  const lines = causes.filter(isObject).flatMap((cause) => {
    const parts = [text(cause.table), text(cause.rule)].filter(Boolean);
    return parts.length ? [parts.join(': ')] : [];
  });
  return [...new Set(lines)].join('\n') || null;
}

/** A data key as a label: `durationMs` reads as a duration, its unit in the value. */
export function factLabel(
  key: string,
  language: ChatLanguage = DEFAULT_CHAT_LANGUAGE,
): string {
  return CHAT_TEXT[language].facts[key] ?? humanize(key.replace(/Ms$/, ''));
}

/** The event's `data` as facts; ids, nested objects and empty values left out. */
export function dataFacts(
  data: Json,
  language: ChatLanguage = DEFAULT_CHAT_LANGUAGE,
): ChatFact[] {
  const words = CHAT_TEXT[language];
  const facts: ChatFact[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!isFactKey(key)) continue;
    const shown = Array.isArray(value)
      ? listValue(key, value, words)
      : scalar(key, value, words);
    if (shown === null) continue;
    facts.push({
      label: factLabel(key, language),
      value: Array.isArray(value) ? shown : clip(shown, MAX_FACT_VALUE),
    });
  }
  return facts;
}

/**
 * The chat message for a delivery's payload (a v1 envelope), in a language.
 * An event's own title (a notification's) is English: in another language
 * the message is named by its event type and subject instead.
 */
export function chatMessageOf(
  payload: Json,
  language: ChatLanguage = DEFAULT_CHAT_LANGUAGE,
): ChatMessage {
  const words = CHAT_TEXT[language];
  const type = text(payload.type) ?? 'event';
  const data = isObject(payload.data) ? payload.data : {};
  const workspace = isObject(payload.workspace) ? payload.workspace : {};
  const subject = isObject(payload.subject) ? payload.subject : {};
  const actor = isObject(payload.actor) ? payload.actor : {};

  const workspaceName =
    text(workspace.name) ?? text(workspace.slug) ?? words.workspace;
  const subjectName = text(subject.name);
  const named = subjectName
    ? `${eventTitle(type, language)}: ${subjectName}`
    : eventTitle(type, language);
  const title = clip(
    (language === 'en' ? text(data.title) : null) ?? named,
    MAX_TITLE,
  );

  const facts: ChatFact[] = [{ label: words.workspace, value: workspaceName }];
  const subjectType = text(subject.type);
  if (subjectName && !title.includes(subjectName) && subjectType) {
    facts.push({
      label: words.subjects[subjectType] ?? humanize(subjectType),
      value: subjectName,
    });
  }
  const severity = text(data.severity);
  if (severity) {
    facts.push({
      label: words.severity,
      value: words.severities[severity.toUpperCase()] ?? humanize(severity),
    });
  }
  const actorLabel = text(actor.name) ?? words.actors[text(actor.kind) ?? ''];
  if (actorLabel) facts.push({ label: words.by, value: actorLabel });
  const sourceLabel = factLabel('sourceName', language);
  facts.push(
    ...dataFacts(
      // Everything is "changed" in something new.
      /\.(created|added)$/.test(type) ? { ...data, fields: null } : data,
      language,
    ).filter(
      // A source name the title already carries says nothing new.
      (fact) => !(fact.label === sourceLabel && title.includes(fact.value)),
    ),
  );

  const summary = text(data.message) ?? text(data.error) ?? healthCauses(data);
  const url = text(subject.url);
  return {
    title,
    summary: summary ? clip(summary, MAX_SUMMARY) : null,
    eventType: type,
    tone: toneOf(type, data.severity, data.to ?? data.state),
    facts: facts.slice(0, MAX_FACTS),
    link: url && /^https?:\/\//i.test(url) ? url : null,
    workspace: workspaceName,
    occurredAt: text(payload.timestamp) ?? new Date().toISOString(),
    test: payload.test === true,
    language,
  };
}

/** The leading mark of a title, the same in every chat. */
export const TONE_MARKS: Readonly<Record<ChatTone, string>> = {
  critical: '🔴',
  warning: '🟠',
  success: '🟢',
  info: '🔵',
};

/** The words Classifyre adds to a message, in its language. */
export function wordsOf(message: ChatMessage): ChatText {
  return CHAT_TEXT[message.language];
}

/** `[Test] ` before a test message's title, else nothing. */
export function testPrefix(message: ChatMessage): string {
  return message.test ? `[${wordsOf(message).test}] ` : '';
}
