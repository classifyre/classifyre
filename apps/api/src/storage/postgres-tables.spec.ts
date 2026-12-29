import { postgresType, sslAttempts } from './postgres-tables';
import { resultViewName } from './result-tables';

describe('columns of a result in PostgreSQL', () => {
  // The types were read back from a real server; see apps/e2e for the whole way.
  it.each([
    ['bool', 'boolean'],
    ['uint8', 'smallint'],
    ['uint32', 'bigint'],
    ['uint64', 'numeric(20,0)'],
    ['float', 'real'],
    ['double', 'double precision'],
    ['decimal128(20, 3)', 'numeric(20,3)'],
    ['timestamp[us, tz=UTC]', 'timestamptz'],
    ['timestamp[ns]', 'timestamp'],
    ['date32[day]', 'date'],
    ['time64[us]', 'time'],
    ['duration[us]', 'bigint'],
    ['large_binary', 'bytea'],
    ['list<element: string>', 'jsonb'],
    ['struct<a: int64, b: string>', 'jsonb'],
    ['dictionary<values=int64, indices=int32, ordered=0>', 'bigint'],
    ['large_string', 'text'],
    ['null', 'text'],
  ])('%s is %s', (arrow, type) => {
    expect(postgresType(arrow)).toBe(type);
  });
});

describe('how it connects', () => {
  it('never weaker than the source asks for', () => {
    expect(sslAttempts('disable')).toEqual([false]);
    expect(sslAttempts(undefined)).toEqual([
      { rejectUnauthorized: false },
      false,
    ]);
    expect(sslAttempts('require')).toEqual([{ rejectUnauthorized: false }]);
    expect(sslAttempts('require', 'CA')).toMatchObject([{ ca: 'CA' }]);
    expect(sslAttempts('verify-full')).toHaveLength(1);
    expect(sslAttempts('verify-full')[0]).not.toMatchObject({
      rejectUnauthorized: false,
    });
    expect(() => sslAttempts('verify-ca')).toThrow('CA certificate');
  });
});

it('names views after the output, apart for each workflow, as SQL takes them', () => {
  const one = resultViewName('Top customers', 'w1');
  expect(one).toMatch(/^top_customers_[0-9a-f]{6}$/);
  expect(resultViewName('Top customers', 'w2')).not.toBe(one);
  expect(resultViewName('x'.repeat(200), 'w1').length).toBeLessThan(63);
});
