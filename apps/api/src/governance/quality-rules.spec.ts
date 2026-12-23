import {
  failureText,
  keyFrom,
  meets,
  percentOf,
  qualityIdentity,
  qualityPassing,
  qualityScore,
  RuleError,
  shownValue,
  validateRule,
} from './quality-rules';

const base = {
  name: 'No personal data in notes',
  dimension: 'conformity',
  type: 'detector',
  metric: 'openFindings',
  operator: 'mustBe',
  threshold: 0,
};

describe('quality rules (GOV §5.4)', () => {
  it('normalises a detector rule and derives key and unit', () => {
    const rule = validateRule({
      ...base,
      columnName: 'notes',
      arguments: { detectorType: 'PII', bogus: 'x' },
    });
    expect(rule).toMatchObject({
      key: 'no-personal-data-in-notes',
      unit: 'findings',
      severity: 'MEDIUM',
      enabled: true,
      columnName: 'notes',
      arguments: { detectorType: 'PII' },
    });
  });

  it('refuses what cannot be measured or compared', () => {
    expect(() => validateRule({ ...base, metric: 'nullValues' })).toThrow(
      RuleError,
    );
    expect(() =>
      validateRule({ ...base, operator: 'mustBeBetween', threshold: 3 }),
    ).toThrow(/low, high/);
    expect(() =>
      validateRule({ ...base, operator: 'mustBeBetween', threshold: [5, 1] }),
    ).toThrow(RuleError);
    expect(() => validateRule({ ...base, threshold: '0' })).toThrow(/number/);
    expect(() =>
      validateRule({
        ...base,
        type: 'metadata',
        metric: 'rowCount',
        columnName: 'id',
      }),
    ).toThrow(/whole table/);
    expect(() => validateRule({ ...base, key: 'Bad Key' })).toThrow(/key/);
  });

  it('keeps what a partial update leaves out', () => {
    const current = validateRule(base);
    const next = validateRule(
      { threshold: 2, operator: 'mustBeLessThan' },
      current,
    );
    expect(next).toMatchObject({
      name: base.name,
      key: current.key,
      operator: 'mustBeLessThan',
      threshold: 2,
    });
  });

  it('compares with inclusive between bounds', () => {
    expect(meets('mustBe', 0, 0)).toBe(true);
    expect(meets('mustNotBe', 0, 0)).toBe(false);
    expect(meets('mustBeGreaterThan', 5, 5)).toBe(false);
    expect(meets('mustBeGreaterOrEqualTo', 5, 5)).toBe(true);
    expect(meets('mustBeLessThan', 4, 5)).toBe(true);
    expect(meets('mustBeLessOrEqualTo', 6, 5)).toBe(false);
    expect(meets('mustBeBetween', 10, [10, 20])).toBe(true);
    expect(meets('mustBeBetween', 21, [10, 20])).toBe(false);
    expect(meets('mustNotBeBetween', 20, [10, 20])).toBe(false);
    expect(meets('mustNotBeBetween', 9, [10, 20])).toBe(true);
  });

  it('says what failed, in words', () => {
    const rule = validateRule({ ...base, columnName: 'notes' });
    expect(failureText(rule, 3)).toBe(
      'notes: 3 findings (must be 0) — No personal data in notes',
    );
    const fresh = validateRule({
      name: 'Fresh',
      dimension: 'timeliness',
      type: 'metadata',
      metric: 'freshness',
      operator: 'mustBeBetween',
      threshold: [0, 24],
    });
    expect(failureText(fresh, 30.25)).toBe(
      '30.25 hours (must be between 0 and 24) — Fresh',
    );
    // A SQL rule's query returns a number of its own: no unit to name.
    expect(
      failureText(
        {
          columnName: null,
          operator: 'mustBe',
          threshold: 0,
          unit: 'value',
          name: 'No negative stock',
        },
        2,
      ),
    ).toBe('2 (must be 0) — No negative stock');
  });

  it('takes percentages unrounded, so a few bad rows never read as none', () => {
    expect(percentOf(1, 100_000)).toBeCloseTo(0.001, 10);
    expect(meets('mustBe', percentOf(1, 100_000), 0)).toBe(false);
    expect(meets('mustBe', percentOf(400, 10_000_000), 0)).toBe(false);
    expect(percentOf(5, 100)).toBe(5);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('meets a whole percentage it reaches exactly', () => {
    expect(meets('mustBeLessOrEqualTo', percentOf(7, 100), 7)).toBe(true);
    expect(meets('mustBeGreaterOrEqualTo', percentOf(29, 100), 29)).toBe(true);
    for (let rows = 1; rows <= 400; rows += 1)
      for (let percent = 0; percent <= 100; percent += 1)
        if ((rows * percent) % 100 === 0)
          expect(percentOf((rows * percent) / 100, rows)).toBe(percent);
  });

  it('shows measured values as the web does', () => {
    // The same cases as apps/web/lib/quality-status.spec.ts.
    expect([0, 0.004, -0.004, 0.0449, 30.256, 12].map(shownValue)).toEqual([
      '0',
      '<0.01',
      '>-0.01',
      '0.04',
      '30.26',
      '12',
    ]);
  });

  it('lets a rule be edited whose schedule or pattern would now be refused', () => {
    const current = {
      ...validateRule({
        name: 'IBAN form',
        dimension: 'conformity',
        type: 'library',
        metric: 'invalidValues',
        columnName: 'iban',
        arguments: { pattern: 'x' },
        operator: 'mustBe',
        threshold: 0,
      }),
      arguments: { pattern: '^(?!DE)' },
      schedule: '0 6 * * MON',
    };
    expect(validateRule({ enabled: false }, current)).toMatchObject({
      enabled: false,
      schedule: '0 6 * * MON',
      arguments: { pattern: '^(?!DE)' },
    });
    expect(() => validateRule({ schedule: '0 6 * * TUE' }, current)).toThrow(
      /never runs/,
    );
    expect(() =>
      validateRule({ arguments: { pattern: '^(?!AT)' } }, current),
    ).toThrow(/cannot be checked here/);
  });

  it('never says 0 for a value that is not', () => {
    const rule = {
      columnName: 'iban',
      operator: 'mustBe' as const,
      threshold: 0,
      unit: 'percent',
      name: 'IBAN filled',
    };
    expect(failureText(rule, 0.004)).toBe(
      'iban: <0.01 percent (must be 0) — IBAN filled',
    );
    expect(failureText(rule, 0.04)).toBe(
      'iban: 0.04 percent (must be 0) — IBAN filled',
    );
  });

  it('measures data freshness in hours, on one column', () => {
    const fresh = {
      name: 'Orders arrive daily',
      dimension: 'timeliness',
      type: 'library',
      metric: 'dataFreshness',
      columnName: 'updated_at',
      operator: 'mustBeLessOrEqualTo',
      threshold: 24,
    };
    expect(validateRule(fresh)).toMatchObject({ unit: 'hours' });
    expect(() => validateRule({ ...fresh, columnName: null })).toThrow(
      /one column/,
    );
    expect(() => validateRule({ ...fresh, unit: 'percent' })).toThrow(
      /percent/,
    );
  });

  it('scores by severity and ignores rules without results', () => {
    expect(qualityScore([])).toBeNull();
    expect(qualityScore([{ severity: 'HIGH', passed: null }])).toBeNull();
    expect(
      qualityScore([
        { severity: 'CRITICAL', passed: true },
        { severity: 'LOW', passed: false },
        { severity: 'INFO', passed: false },
      ]),
    ).toBe(89);
  });

  it('ticks the checklist only when nothing failed and nothing is unknown', () => {
    const good = { rules: 2, failing: 0, unmeasured: 0, score: 100 };
    expect(qualityPassing(good)).toBe(true);
    expect(qualityPassing({ ...good, failing: 1 })).toBe(false);
    expect(qualityPassing({ ...good, unmeasured: 1 })).toBe(false);
    expect(qualityPassing({ ...good, score: null })).toBe(false);
  });

  it('keeps one identity per rule', () => {
    expect(qualityIdentity('r1')).toHaveLength(64);
    expect(qualityIdentity('r1')).toBe(qualityIdentity('r1'));
    expect(qualityIdentity('r1')).not.toBe(qualityIdentity('r2'));
    expect(keyFrom('Null values in E-mail!')).toBe('null-values-in-e-mail');
  });
});
