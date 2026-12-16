/**
 * The end of a failed scan's log, kept with the run in PostgreSQL.
 *
 * A run's whole log is kept only with object storage or RUNNER_LOG_DIR; without
 * either it lives in the API pod's memory until the run ends, and a failed scan
 * then showed an empty log in the app and over MCP, with the cause gone. This
 * excerpt is always stored, so the cause of a failure is always there.
 *
 * It starts where the error starts (the first traceback or ERROR line near the
 * end) so a long traceback is kept whole, and never keeps fewer than the last
 * {@link ERROR_LOG_MIN_LINES} lines.
 */

export interface ErrorLogEntry {
  timestamp: string;
  stream: 'stdout' | 'stderr' | 'combined';
  message: string;
}

/** Always kept: the context right before the end. */
export const ERROR_LOG_MIN_LINES = 50;
/** How far back an error may start and still be kept whole. */
export const ERROR_LOG_MAX_LINES = 500;
/** The excerpt's size in characters; beyond it the end is kept. */
export const ERROR_LOG_MAX_CHARS = 128 * 1024;
/** One line longer than this is cut. */
const LINE_CHARS = 8 * 1024;

const ERROR_START = [
  /^\s*Traceback \(most recent call last\)/,
  // The CLI's "ERROR:src.main: …" and the "[ERROR]" / "ERROR -" variants.
  /^\s*\[?(ERROR|FATAL|CRITICAL)\]?\s*[:\-|\s]/i,
  // Timestamped: "2026-07-15 10:00:00,123 - name - ERROR - message".
  /^\s*\d{4}-\d{2}-\d{2}[T ][\d:.,]+\s*[-|]?\s*[^-|]*[-|]\s*(ERROR|FATAL|CRITICAL)\b/i,
];

function startsError(message: string): boolean {
  return ERROR_START.some((pattern) => pattern.test(message));
}

function cut<T extends ErrorLogEntry>(entry: T): T {
  return entry.message.length > LINE_CHARS
    ? {
        ...entry,
        message: `${entry.message.slice(0, LINE_CHARS)} … [line cut]`,
      }
    : entry;
}

/** The lines of a failed run's log worth keeping: the whole error and what led to it. */
export function errorLogExcerpt<T extends ErrorLogEntry>(entries: T[]): T[] {
  if (entries.length === 0) return [];
  const windowStart = Math.max(0, entries.length - ERROR_LOG_MAX_LINES);
  let start = Math.max(0, entries.length - ERROR_LOG_MIN_LINES);
  for (let i = windowStart; i < start; i++) {
    if (startsError(entries[i].message)) {
      start = i;
      break;
    }
  }
  const kept = entries.slice(start).map(cut);

  let chars = kept.reduce((sum, entry) => sum + entry.message.length, 0);
  while (kept.length > 1 && chars > ERROR_LOG_MAX_CHARS) {
    chars -= kept.shift()!.message.length;
  }
  return kept;
}

/** A stored excerpt with output that arrived after the run was failed. */
export function mergeErrorLog<T extends ErrorLogEntry>(
  stored: T[],
  late: T[],
): T[] {
  return errorLogExcerpt([...stored, ...late]);
}

/** Read a stored excerpt back, ignoring anything that is not one. */
export function parseErrorLog(value: unknown): ErrorLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): ErrorLogEntry[] => {
    if (!raw || typeof raw !== 'object') return [];
    const entry = raw as Record<string, unknown>;
    if (typeof entry.message !== 'string') return [];
    const stream =
      entry.stream === 'stdout' || entry.stream === 'stderr'
        ? entry.stream
        : 'combined';
    return [
      {
        timestamp:
          typeof entry.timestamp === 'string'
            ? entry.timestamp
            : new Date(0).toISOString(),
        stream,
        message: entry.message,
      },
    ];
  });
}
