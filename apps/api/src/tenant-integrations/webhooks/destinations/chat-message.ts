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
}

/** Most facts one message lists: enough to act on, short enough to read. */
export const MAX_FACTS = 10;
const MAX_FACT_VALUE = 300;
const MAX_SUMMARY = 1000;

/** Event names that read badly when spelled out from their type. */
const EVENT_TITLES: Readonly<Record<string, string>> = {
  'source.first_scan': 'First scan finished',
  'findings.spike': 'Findings spike',
  'findings.mass_resolved': 'Many findings resolved',
  'inquiry.new_matches': 'New inquiry matches',
  'governance.role_assigned': 'Data role assigned',
  'governance.status_changed': 'Data status changed',
  'governance.quality_failing': 'Data quality failing',
  'governance.rows_changed': 'Row policy changed',
  'data.read': 'Data read',
};

/** `scan.failed` → `Scan failed`; `access_request.created` → `Access request created`. */
export function eventTitle(type: string): string {
  return EVENT_TITLES[type] ?? humanize(type);
}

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

/** The event's own severity first; otherwise what its action suggests. */
export function toneOf(type: string, severity: unknown): ChatTone {
  if (typeof severity === 'string') {
    const tone = SEVERITY_TONES[severity.toUpperCase()];
    if (tone) return tone;
  }
  if (CRITICAL_ACTIONS.test(type)) return 'critical';
  if (WARNING_ACTIONS.test(type)) return 'warning';
  if (SUCCESS_ACTIONS.test(type)) return 'success';
  return 'info';
}

const ACTOR_LABELS: Readonly<Record<string, string>> = {
  person: 'A person',
  agent: 'An AI agent',
  integration: 'An integration',
};

/** Data keys shown elsewhere in the message, or of no use to a reader. */
const SKIPPED_KEYS = new Set([
  'title',
  'message',
  'error',
  'severity',
  'operation',
]);

/** Labels that say more than the key spelled out. */
const FACT_LABELS: Readonly<Record<string, string>> = {
  fields: 'Changed',
  changes: 'Changes',
  rowCount: 'Rows',
  newCount: 'New matches',
  totalFindings: 'Findings',
  triggerType: 'Trigger',
  sourceName: 'Source',
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** A scalar for people: numbers grouped, `…Ms` as a duration, codes as words. */
function scalar(key: string, value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // SCHEDULED, COMPLETED: codes, shown as words.
    return /^[A-Z][A-Z0-9_]+$/.test(trimmed) ? humanize(trimmed) : trimmed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return /Ms$/.test(key)
      ? formatDuration(value)
      : value.toLocaleString('en-US');
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return null;
}

/** `{ field, from, to }` → `status: Pending → Approved`. */
function change(entry: Json): string | null {
  const field = text(entry.field);
  if (!field) return null;
  const from = scalar('', entry.from) ?? '–';
  const to = scalar('', entry.to) ?? '–';
  return `${field}: ${from} → ${to}`;
}

/** What names an object in a list: a table's SQL name, a title, a name. */
function nameOf(entry: Json): string | null {
  return text(entry.sqlName) ?? text(entry.name) ?? text(entry.title);
}

function listValue(key: string, items: unknown[]): string | null {
  if (!items.length) return null;
  const parts = items
    .map((item) => {
      if (isObject(item))
        return key === 'changes' ? change(item) : nameOf(item);
      return scalar(key, item);
    })
    .filter((part): part is string => part !== null);
  if (!parts.length) return `${items.length} items`;
  return parts.join(key === 'changes' ? '; ' : ', ');
}

/** The event's `data` as facts; ids, nested objects and empty values left out. */
export function dataFacts(data: Json): ChatFact[] {
  const facts: ChatFact[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (SKIPPED_KEYS.has(key) || key === 'id' || /Ids?$/.test(key)) continue;
    const shown = Array.isArray(value)
      ? listValue(key, value)
      : scalar(key, value);
    if (shown === null) continue;
    facts.push({
      // `durationMs` reads as a duration: its unit is in the value.
      label: FACT_LABELS[key] ?? humanize(key.replace(/Ms$/, '')),
      value: clip(shown, MAX_FACT_VALUE),
    });
  }
  return facts;
}

/** The chat message for a delivery's payload (a v1 envelope). */
export function chatMessageOf(payload: Json): ChatMessage {
  const type = text(payload.type) ?? 'event';
  const data = isObject(payload.data) ? payload.data : {};
  const workspace = isObject(payload.workspace) ? payload.workspace : {};
  const subject = isObject(payload.subject) ? payload.subject : {};
  const actor = isObject(payload.actor) ? payload.actor : {};

  const workspaceName =
    text(workspace.name) ?? text(workspace.slug) ?? 'Workspace';
  const subjectName = text(subject.name);
  const title =
    text(data.title) ??
    (subjectName ? `${eventTitle(type)}: ${subjectName}` : eventTitle(type));

  const facts: ChatFact[] = [{ label: 'Workspace', value: workspaceName }];
  const subjectType = text(subject.type);
  if (subjectName && !title.includes(subjectName) && subjectType) {
    facts.push({ label: humanize(subjectType), value: subjectName });
  }
  const severity = text(data.severity);
  if (severity) facts.push({ label: 'Severity', value: humanize(severity) });
  const actorLabel = ACTOR_LABELS[text(actor.kind) ?? ''];
  if (actorLabel) facts.push({ label: 'By', value: actorLabel });
  facts.push(
    ...dataFacts(data).filter(
      // A source name the title already carries says nothing new.
      (fact) => !(fact.label === 'Source' && title.includes(fact.value)),
    ),
  );

  const summary = text(data.message) ?? text(data.error);
  const url = text(subject.url);
  return {
    title,
    summary: summary ? clip(summary, MAX_SUMMARY) : null,
    eventType: type,
    tone: toneOf(type, data.severity),
    facts: facts.slice(0, MAX_FACTS),
    link: url && /^https?:\/\//i.test(url) ? url : null,
    workspace: workspaceName,
    occurredAt: text(payload.timestamp) ?? new Date().toISOString(),
    test: payload.test === true,
  };
}

/** The leading mark of a title, the same in every chat. */
export const TONE_MARKS: Readonly<Record<ChatTone, string>> = {
  critical: '🔴',
  warning: '🟠',
  success: '🟢',
  info: '🔵',
};

export const TEST_NOTE = 'Test event: example data, nothing happened.';
export const OPEN_LABEL = 'Open in Classifyre';
