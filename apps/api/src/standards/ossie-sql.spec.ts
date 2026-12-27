import { toOssie011, ossieExpression, type OssieModel } from './ossie';
import { isPortableSql } from './ossie-sql';

describe('the portable SQL of Ossie', () => {
  it.each([
    'SUM(net_amount)',
    'COUNT(*)',
    "SUM(net) FILTER(WHERE status IN ('paid', 'open') AND NOT region IS NULL)",
    "COUNT(DISTINCT id) FILTER(WHERE day >= CAST('2026-01-01' AS DATE))",
    'AGG(returns.amount) / NULLIF(AGG(order_lines.net), 0)',
    "SUM(CASE WHEN status = 'paid' THEN net ELSE 0 END)",
    'AVG(CAST(price AS DECIMAL(12, 2))) * 100 % 7',
    "MAX(day) - DATE '2026-01-01'",
    'SUM("unit price" * "select")',
    'PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY net)',
    "MIN(first || ' // ' || last)",
    'DATEDIFF(day, a.start_date, b.end_date)',
    "MAX(CASE WHEN a <> b THEN 'x' ELSE 'y' END)",
    'SUM(orders.array)',
  ])('is %s', (sql) => expect(isPortableSql(sql)).toBe(true));

  it.each([
    'SUM(net::DECIMAL)',
    'SUM(net) // 2',
    'SUM(net ** 2)',
    'COUNT(items[1])',
    "DATE_DIFF('day', a, b)",
    "DATEDIFF('day', a, b)",
    'QUANTILE_CONT(net, 0.5)',
    'LIST(name)',
    'COUNT_IF(paid)',
    "MAX(day) - INTERVAL '1' DAY",
    "MAX(at) - TIMESTAMP '2026-01-01'",
    "SUM(net) FILTER(WHERE at > CAST('2026-01-01' AS TIMESTAMPTZ))",
    'SUM(CAST(net AS HUGEINT))',
    'SUM(CAST(at AS TIMESTAMP WITH TIME ZONE))',
    'SUM(net) -- all of it',
    'SUM((SELECT 1))',
    '"my function"(net)',
    'main.my_macro(net)',
    'LIST_SUM({a: 1})',
  ])('is not %s', (sql) => expect(isPortableSql(sql)).toBe(false));

  it('is where a calculation goes; another has the name of its language', () => {
    expect(ossieExpression('SUM("date")')).toEqual({ sql: 'SUM("DATE")' });
    expect(ossieExpression('MEDIAN(a)::INT')).toEqual({
      nonportable_dialects: [
        { dialect: 'DUCKDB', expression: 'MEDIAN(a)::INT' },
      ],
    });
    // DuckDB knows no metrics.
    expect(ossieExpression('AGG(t.a)::INT')).toEqual({
      nonportable_dialects: [
        { dialect: 'CLASSIFYRE', expression: 'AGG(t.a)::INT' },
      ],
    });
  });

  it('is all that 0.1.1 has room for', () => {
    const metric = (name: string, sql: string) => ({
      name,
      expression: ossieExpression(sql),
    });
    const model: OssieModel = {
      version: '0.3.0.dev0',
      name: 'm',
      datasets: [
        {
          name: 't',
          source: { kind: 'table', identifier: ['a', 'b', 't'] },
          fields: [{ name: 'a', expression: { sql: 'a' } }],
          metrics: [metric('total', 'SUM(a)'), metric('spread', 'MAD(a)')],
        },
      ],
      metrics: [
        metric('twice', 'AGG(t.total) * 2'),
        metric('built_on_it', 'AGG(t.spread) / 2'),
        metric('built_on_that', 'AGG(built_on_it) + 1'),
      ],
    };
    const [{ metrics }] = toOssie011(model).semantic_model as {
      metrics: { name: string }[];
    }[];
    expect(metrics.map(({ name }) => name)).toEqual(['total', 'twice']);
  });
});
