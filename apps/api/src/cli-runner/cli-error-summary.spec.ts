import { cliErrorSummary } from './cli-error-summary';
import { knownScanError } from './known-scan-error';

/** As a scan of a stopped web service really ended, shortened. */
const REFUSED = `INFO:__main__: Validating recipe for custom...
ERROR:__main__: Aborting: Connection test failed: ConnectionError: HTTPConnectionPool(host='api', port=8080): Failed to establish a new connection: [Errno 111] Connection refused
Traceback (most recent call last):
  File "urllib3/connection.py", line 252, in _new_conn
    sock = connection.create_connection(
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
ConnectionRefusedError: [Errno 111] Connection refused

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "requests/adapters.py", line 729, in send
    raise ConnectionError(e, request=request)
requests.exceptions.ConnectionError: Max retries exceeded with url: /weather.json


Termination reason: Error`;

describe('cliErrorSummary', () => {
  it('says that the job is gone, not what a detector could not load', () => {
    const gone =
      'Kubernetes Job demo/extract-1 was not found. It may have been deleted by TTL.';
    expect(
      cliErrorSummary(
        `ERROR:src.detectors: Failed to import iban\nINFO:__main__: Phase 2 complete\n\n\n${gone}`,
      ),
    ).toBe(gone);
  });

  it('takes the logged error above a chain of tracebacks', () => {
    const summary = cliErrorSummary(REFUSED);
    expect(summary).toMatch(/^Aborting: Connection test failed/);
    expect(summary).not.toContain('Traceback');
    expect(knownScanError(summary)?.reason).toBe('unreachable');
  });

  it('takes the exception of a traceback nobody logged', () => {
    const output = REFUSED.split('\n').filter((l) => !l.startsWith('ERROR'));
    expect(cliErrorSummary(output.join('\n'))).toBe(
      'requests.exceptions.ConnectionError: Max retries exceeded with url: /weather.json',
    );
  });

  it('does not blame an earlier error for a later crash', () => {
    const output = `ERROR:detector: one file could not be read
INFO:__main__: going on
Traceback (most recent call last):
  File "main.py", line 1, in main
MemoryError`;
    expect(cliErrorSummary(output)).toBe('MemoryError');
  });

  it('takes the last logged error, else the last words', () => {
    expect(cliErrorSummary('ERROR:a: first\nERROR:b: second')).toBe('second');
    expect(cliErrorSummary('killed by signal 9')).toBe('killed by signal 9');
    expect(cliErrorSummary('INFO:a: fine')).toBeUndefined();
    expect(cliErrorSummary('')).toBeUndefined();
  });
});

describe('knownScanError', () => {
  it.each([
    [
      'unreachable',
      'connection to server at "postgres" (10.4.2.9), port 5432 failed: Connection refused',
    ],
    [
      'unreachable',
      'could not translate host name "db.internal" to address: Name or service not known',
    ],
    [
      'sign_in',
      'connection to server at "db", port 5432 failed: FATAL: password authentication failed for user "reader"',
    ],
    ['sign_in', "(1045, \"Access denied for user 'reader'@'10.0.0.1'\")"],
    ['access_denied', 'permission denied for table invoices'],
    [
      'access_denied',
      'An error occurred (AccessDenied) when calling ListObjects',
    ],
    ['rate_limited', 'HTTP 429 Too Many Requests'],
    ['timeout', 'Read timed out. (read timeout=20)'],
    ['certificate', 'SSLError: certificate verify failed'],
  ])('knows %s from what Python and databases say', (reason, text) => {
    expect(knownScanError(text)?.reason).toBe(reason);
  });

  it('reads no status code out of other numbers', () => {
    expect(knownScanError('Row 14013 of 4290 could not be parsed')).toBeNull();
    expect(knownScanError(null)).toBeNull();
  });
});
