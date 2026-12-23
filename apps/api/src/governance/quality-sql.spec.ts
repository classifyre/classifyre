import {
  compileQuality,
  measuredOf,
  redactQueryError,
  scalarQueryProblem,
} from './quality-sql';

describe('scalarQueryProblem', () => {
  it('accepts a balanced query with parentheses inside strings', () => {
    expect(
      scalarQueryProblem(
        "SELECT COUNT(*) FROM {object} WHERE note <> ')' AND name = 'O''Brien'",
      ),
    ).toBeNull();
  });

  it('refuses a query that closes the parenthesis it is measured in', () => {
    expect(
      scalarQueryProblem(
        'SELECT 1) AS q_0, email FROM {object} GROUP BY email LIMIT 10 --',
      ),
    ).toMatch(/parenthesis|Comments/);
    expect(
      scalarQueryProblem('SELECT 1) AS q_0, email FROM t GROUP BY (email'),
    ).toMatch(/never opened/);
  });

  it('refuses comments, escaped and dollar-quoted strings', () => {
    expect(scalarQueryProblem('SELECT 1 /* ) */')).toMatch(/Comments/);
    expect(scalarQueryProblem("SELECT E'\\'' ")).toMatch(/Escaped/);
    expect(scalarQueryProblem('SELECT $$)$$')).toMatch(/Dollar/);
    expect(scalarQueryProblem("SELECT 'open")).toMatch(/unclosed/);
    expect(scalarQueryProblem('SELECT 1; SELECT 2')).toMatch(/one statement/);
  });

  it('keeps a word ending in e before a quote apart from E-strings', () => {
    expect(
      scalarQueryProblem("SELECT COUNT(*) FROM t WHERE name ILIKE'a%'"),
    ).toBeNull();
  });

  it('turns a breaking sql rule into an error, not SQL', () => {
    const compiled = compileQuality(
      's.p.t',
      ['email'],
      [
        {
          id: 'r',
          type: 'sql',
          metric: 'custom',
          columnName: null,
          arguments: { query: 'SELECT 1) AS q_0, email FROM {object} --' },
        },
      ],
    );
    expect(compiled.errors.get('r')).toBeDefined();
    expect(compiled.sql).not.toContain('email');
  });
});

describe('redactQueryError', () => {
  it('cuts the value an engine error quotes', () => {
    expect(
      redactQueryError(
        "Conversion Error: Could not convert string 'jane@example.test' to INT32",
      ),
    ).toBe("Conversion Error: Could not convert string '…' to INT32");
  });

  it('keeps short quoted identifiers', () => {
    expect(redactQueryError('Binder Error: column "email" not found')).toBe(
      'Binder Error: column "email" not found',
    );
  });
});

describe('counts on an empty table', () => {
  it('are 0, not the NULL a bare SUM returns', () => {
    const { sql } = compileQuality(
      's.p.t',
      ['email'],
      [
        {
          id: 'r',
          type: 'library',
          metric: 'nullValues',
          columnName: 'email',
          arguments: {},
        },
      ],
    );
    expect(sql).toContain(
      'COALESCE(SUM(CASE WHEN "email" IS NULL THEN 1 ELSE 0 END), 0) AS q_0',
    );
  });
});

describe('data freshness', () => {
  const compile = (columnType: string | null) =>
    compileQuality(
      's.p.t',
      ['updated_at', 'email'],
      [
        {
          id: 'fresh',
          type: 'library',
          metric: 'dataFreshness',
          columnName: 'updated_at',
          columnType,
          arguments: {},
        },
        {
          id: 'nulls',
          type: 'library',
          metric: 'nullValues',
          columnName: 'email',
          arguments: {},
        },
      ],
    );

  it('is the hours since the newest value, whatever the session time zone', () => {
    for (const type of [
      'TIMESTAMP WITH TIME ZONE',
      'timestamp',
      'DATE',
      null,
    ]) {
      expect(compile(type).sql).toContain(
        '(EPOCH(CURRENT_TIMESTAMP) - EPOCH(MAX("updated_at"))) / 3600.0 AS q_0',
      );
    }
  });

  it('reads dates kept as text, with the offset they name', () => {
    const { sql } = compile('VARCHAR');
    expect(sql).toContain('EPOCH(TRY_CAST("updated_at" AS TIMESTAMPTZ))');
    expect(sql).toContain('EPOCH(TRY_CAST("updated_at" AS TIMESTAMP))');
  });

  it('refuses a column that is no date, without spoiling the other rules', () => {
    const compiled = compile('BIGINT');
    expect(compiled.errors.get('fresh')).toMatch(/not a date or time/);
    expect(compiled.sql).not.toContain('EPOCH');
    expect(compiled.aliases.has('nulls')).toBe(true);
  });
});

describe('measuredOf', () => {
  const count = { metric: 'nullValues', unit: 'rows' };
  const fresh = { metric: 'dataFreshness', unit: 'hours' };

  it('takes percentages of the rows read', () => {
    expect(measuredOf({ ...count, unit: 'percent' }, 1, 200)).toEqual({
      value: 0.5,
      error: null,
    });
    expect(measuredOf(count, 3, 200)).toEqual({ value: 3, error: null });
  });

  it('does not take a missing number for a result', () => {
    expect(measuredOf(count, null, 5).error).toMatch(/no number/);
    expect(measuredOf(fresh, null, 0).error).toMatch(/No row has a date/);
  });

  it('forgives a clock slightly ahead, not dates in the future', () => {
    expect(measuredOf(fresh, -1.5, 5)).toEqual({ value: 0, error: null });
    expect(measuredOf(fresh, -48, 5)).toEqual({
      value: null,
      error: 'The newest date in this column is in the future.',
    });
  });
});
