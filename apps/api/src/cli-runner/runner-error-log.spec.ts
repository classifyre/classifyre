import {
  ERROR_LOG_MAX_CHARS,
  ERROR_LOG_MAX_LINES,
  ERROR_LOG_MIN_LINES,
  errorLogExcerpt,
  mergeErrorLog,
} from './runner-error-log';

const line = (message: string) => ({
  timestamp: '2026-12-16T10:00:00.000Z',
  stream: 'combined' as const,
  message,
});
const info = (n: number) =>
  Array.from({ length: n }, (_, i) => line(`INFO:src.pipeline: step ${i}`));

const TRACEBACK = [
  'ERROR:src.main: Scan failed',
  'Traceback (most recent call last):',
  '  File "/app/src/sources/postgresql/source.py", line 120, in connect',
  '    conn = psycopg.connect(dsn)',
  'psycopg.OperationalError: connection refused (port 5433)',
  '',
  'During handling of the above exception, another exception occurred:',
  '',
  'Traceback (most recent call last):',
  '  File "/app/main.py", line 40, in main',
  'RuntimeError: could not reach the source',
].map(line);

describe('errorLogExcerpt', () => {
  it('keeps the whole error from where it starts, more than the last 50 lines', () => {
    const tail = info(80);
    const entries = [...info(500), ...TRACEBACK, ...tail];

    const kept = errorLogExcerpt(entries);

    expect(kept[0].message).toBe('ERROR:src.main: Scan failed');
    expect(kept).toHaveLength(TRACEBACK.length + tail.length);
    expect(kept.at(-1)).toEqual(tail.at(-1));
  });

  it('keeps at least the last 50 lines when the error is at the very end', () => {
    const entries = [...info(500), ...TRACEBACK];

    const kept = errorLogExcerpt(entries);

    expect(kept).toHaveLength(ERROR_LOG_MIN_LINES);
    expect(kept.at(-1)?.message).toBe(
      'RuntimeError: could not reach the source',
    );
  });

  it('keeps the last 50 lines when no line says error', () => {
    const kept = errorLogExcerpt(info(300));
    expect(kept).toHaveLength(ERROR_LOG_MIN_LINES);
    expect(kept[0].message).toBe('INFO:src.pipeline: step 250');
  });

  it('keeps a short log whole', () => {
    expect(errorLogExcerpt(info(7))).toHaveLength(7);
    expect(errorLogExcerpt([])).toEqual([]);
  });

  it('looks back no further than its line cap', () => {
    const entries = [...TRACEBACK, ...info(ERROR_LOG_MAX_LINES + 100)];
    const kept = errorLogExcerpt(entries);
    expect(kept).toHaveLength(ERROR_LOG_MIN_LINES);
  });

  it('stays within its size cap, keeping the end', () => {
    const big = Array.from({ length: 200 }, (_, i) =>
      line(`ERROR:x: ${i} ${'y'.repeat(2000)}`),
    );
    const kept = errorLogExcerpt(big);
    const chars = kept.reduce((sum, e) => sum + e.message.length, 0);
    expect(chars).toBeLessThanOrEqual(ERROR_LOG_MAX_CHARS);
    expect(kept.at(-1)).toEqual(big.at(-1));
  });
});

describe('mergeErrorLog', () => {
  it('adds output that arrived after the run was failed', () => {
    const stored = info(60);
    const late = TRACEBACK;

    const merged = mergeErrorLog(stored, late);

    expect(merged.map((e) => e.message)).toContain(
      'ERROR:src.main: Scan failed',
    );
    expect(merged.at(-1)?.message).toBe(
      'RuntimeError: could not reach the source',
    );
    expect(merged).toHaveLength(ERROR_LOG_MIN_LINES);
  });
});
