import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { validateOdcs } from '../standards/bitol';
import {
  fromContract,
  sameCheck,
  toContract,
  type ContractInput,
  type ContractRule,
} from './odcs';
import { validateRule } from './quality-rules';

const plan = (
  object: Record<string, unknown>,
  rest: Record<string, unknown> = {},
) => fromContract({ kind: 'DataContract', schema: [object], ...rest });

const ofColumn = (prop: Record<string, unknown>) =>
  plan({ name: 'orders', properties: [{ name: 'email', ...prop }] });

const brief = (rules: ReturnType<typeof fromContract>['rules']) =>
  rules.map((r) => [
    r.key,
    r.columnName,
    r.metric,
    r.operator,
    r.threshold,
    r.arguments,
  ]);

describe('importing the examples of the standard itself', () => {
  const contract = parse(
    readFileSync(
      join(__dirname, 'fixtures', 'odcs-v3.2.0-examples.yaml'),
      'utf8',
    ),
  ) as Record<string, any>;
  const result = fromContract(contract);

  it('is valid but for the IBAN example, whose pattern is misplaced there', () => {
    const problems = validateOdcs(contract);
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) {
      expect(problem).toMatch(/^schema\.0\.properties\.5\.quality\.0\b/);
    }
  });

  it('turns every check it can run into a rule that is valid here', () => {
    for (const rule of result.rules) {
      expect(() => validateRule(rule)).not.toThrow();
    }
    expect(result.rules.map((r) => r.key)).toEqual([
      'orders_row_count',
      'orders_unique_tenant_order',
      'order_id_no_nulls',
      'order_status_null_percent',
      'email_missing_values',
      'email_duplicate_values',
      'line_item_unit_valid_values',
      'iban_pattern_check',
      'phone_duplicate_percent',
      'count_less_than_3600',
      'carrier-sql',
      'carrier-sql-2',
      'carrier-sql-2-must-be-less-than',
      'latency_4_days',
    ]);
  });

  it('names everything else, with the reason', () => {
    expect(result.skipped).toEqual([
      {
        path: 'schema[0].quality[2]',
        reason: 'soda_duplicate_percent: engine soda is not evaluated here.',
      },
      {
        path: 'schema[0].quality[3]',
        reason:
          'row_count_btwn_10_50: engine greatExpectations is not evaluated here.',
      },
      {
        path: 'schema[0].properties[3].quality[0]',
        reason:
          'email_verified_text: a text for people, not a check that can run.',
      },
      {
        path: 'slaProperties[0].schedule',
        reason: expect.stringContaining('latency_4_days'),
      },
      {
        path: 'slaProperties[1]',
        reason: 'generalAvailability is not checked here.',
      },
      {
        path: 'slaProperties[3]',
        reason: 'frequency is not checked here.',
      },
    ]);
  });

  it('is the same the second time', () => {
    expect(fromContract(contract)).toEqual(result);
  });
});

describe('what a column promises becomes a rule', () => {
  it('required, unique', () => {
    expect(brief(ofColumn({ required: true, unique: true }).rules)).toEqual([
      ['email-required', 'email', 'nullValues', 'mustBe', 0, {}],
      ['email-unique', 'email', 'duplicateValues', 'mustBe', 0, {}],
    ]);
    expect(ofColumn({ required: false, unique: false }).rules).toEqual([]);
  });

  it('a primary key: filled and unique, together when it is composite', () => {
    expect(
      brief(ofColumn({ primaryKey: true, required: true }).rules).map(
        ([key]) => key,
      ),
    ).toEqual(['email-required', 'email-unique']);
    const composite = plan({
      name: 'orders',
      properties: [
        { name: 'order_id', primaryKey: true, primaryKeyPosition: 2 },
        { name: 'tenant_id', primaryKey: true, primaryKeyPosition: 1 },
      ],
    });
    expect(brief(composite.rules)).toEqual([
      ['order_id-required', 'order_id', 'nullValues', 'mustBe', 0, {}],
      ['tenant_id-required', 'tenant_id', 'nullValues', 'mustBe', 0, {}],
      [
        'primary-key',
        null,
        'duplicateValues',
        'mustBe',
        0,
        { properties: ['tenant_id', 'order_id'] },
      ],
    ]);
  });

  it('enum and pattern', () => {
    const result = ofColumn({
      enum: [{ value: 'new', label: 'New' }, { value: 2 }, { value: true }],
      logicalTypeOptions: { pattern: '^[a-z]+$', maxLength: 5 },
    });
    expect(brief(result.rules)).toEqual([
      [
        'email-allowed-values',
        'email',
        'invalidValues',
        'mustBe',
        0,
        { validValues: ['new', 2, 'true'] },
      ],
      [
        'email-pattern',
        'email',
        'invalidValues',
        'mustBe',
        0,
        { pattern: '^[a-z]+$' },
      ],
    ]);
    expect(result.skipped).toEqual([
      {
        path: 'schema[0].properties[0].logicalTypeOptions',
        reason: 'maxLength: not checked here.',
      },
    ]);
  });

  it('is not said twice when the contract already has the check', () => {
    const result = ofColumn({
      required: true,
      quality: [{ id: 'filled', metric: 'nullValues', mustBe: 0 }],
    });
    expect(result.rules.map((r) => r.key)).toEqual(['filled']);
  });

  it('keeps its own key when a rule already took it', () => {
    const result = ofColumn({
      required: true,
      quality: [
        { id: 'email-required', metric: 'missingValues', mustBeLessThan: 5 },
      ],
    });
    expect(result.rules.map((r) => [r.key, r.metric])).toEqual([
      ['email-required', 'missingValues'],
      ['email-required-2', 'nullValues'],
    ]);
  });

  it('gives keys the rules accept, whatever the column is called', () => {
    const result = plan({
      name: 't',
      properties: [
        { name: 'E-Mail Adresse (privat)', required: true },
        { name: '客户', required: true },
        { name: 'x'.repeat(100), required: true },
      ],
    });
    expect(result.rules).toHaveLength(3);
    for (const rule of result.rules) {
      expect(() => validateRule(rule)).not.toThrow();
    }
    expect(new Set(result.rules.map((r) => r.key)).size).toBe(3);
  });

  it('says that references between tables are not checked', () => {
    const result = plan({
      name: 'orders',
      relationships: [{ from: 'a', to: 'b.a' }],
      properties: [{ name: 'a', relationships: [{ to: 'b.a' }] }],
    });
    expect(result.skipped.map((s) => s.path)).toEqual([
      'schema[0].relationships',
      'schema[0].properties[0].relationships',
    ]);
  });
});

describe('reading a rule as the standard writes it', () => {
  const one = (quality: Record<string, unknown>) =>
    ofColumn({ quality: [{ id: 'r', ...quality }] });

  it('makes one rule per comparison', () => {
    const result = one({
      name: 'Few missing',
      metric: 'nullValues',
      mustBeLessThan: 100,
      mustNotBe: 7,
    });
    expect(
      result.rules.map((r) => [r.key, r.name, r.operator, r.threshold]),
    ).toEqual([
      ['r', 'Few missing', 'mustNotBe', 7],
      [
        'r-must-be-less-than',
        'Few missing (must be less than)',
        'mustBeLessThan',
        100,
      ],
    ]);
  });

  it('takes dimension synonyms and the deprecated `rule`', () => {
    const [rule] = one({
      rule: 'nullValues',
      mustBe: 0,
      dimension: 'cp',
    }).rules;
    expect(rule).toMatchObject({
      type: 'library',
      metric: 'nullValues',
      dimension: 'completeness',
    });
    expect(
      one({ metric: 'duplicateValues', mustBe: 0 }).rules[0],
    ).toMatchObject({ dimension: 'uniqueness' });
  });

  it('takes the severities of the standard, and says which it does not know', () => {
    const severity = (value: string) => {
      const result = one({ metric: 'nullValues', mustBe: 0, severity: value });
      return [result.rules[0].severity, result.skipped];
    };
    expect(severity('error')).toEqual(['HIGH', []]);
    expect(severity('warning')).toEqual(['MEDIUM', []]);
    expect(severity('info')).toEqual(['INFO', []]);
    expect(severity('Critical')).toEqual(['CRITICAL', []]);
    expect(severity('sev1')).toEqual([
      'MEDIUM',
      [
        {
          path: 'schema[0].properties[0].quality[0].severity',
          reason: 'r: severity sev1 is not known here; MEDIUM is used.',
        },
      ],
    ]);
  });

  it('counts only nulls when only null is said to be missing', () => {
    expect(
      one({
        metric: 'missingValues',
        mustBe: 0,
        arguments: { missingValues: [null] },
      }).rules[0],
    ).toMatchObject({ metric: 'nullValues', arguments: {} });
  });

  it('does not run a rule whose meaning it would change', () => {
    const filtered = one({
      metric: 'nullValues',
      mustBe: 0,
      arguments: { filter: "status = 'open'" },
    });
    expect(filtered.rules).toEqual([]);
    expect(filtered.skipped[0].reason).toBe(
      'r: the argument filter is not known here, and without it the rule would measure something else.',
    );
    const truth = one({ type: 'sql', query: 'SELECT true', mustBe: true });
    expect(truth.rules).toEqual([]);
    expect(truth.skipped[0].reason).toMatch(/mustBe compares with true/);
  });

  it('runs queries with either way of naming the table and column', () => {
    for (const [table, column] of [
      ['{object}', '{property}'],
      ['{table}', '{column}'],
      ['${table}', '${column}'],
      ['${object}', '${property}'],
    ]) {
      const [rule] = one({
        type: 'sql',
        query: `SELECT COUNT(${column}) FROM ${table}`,
        mustBe: 0,
      }).rules;
      expect(validateRule(rule).arguments.query).toBe(
        'SELECT COUNT({property}) FROM {object}',
      );
    }
  });
});

describe('latency', () => {
  const sla = (entry: Record<string, unknown>) =>
    plan(
      { name: 's.p.orders', physicalName: 'orders' },
      { slaProperties: [{ property: 'latency', ...entry }] },
    );

  it('is the age of the newest value of its element, in hours', () => {
    for (const [value, unit, hours] of [
      [4, 'd', 96],
      ['4', 'days', 96],
      [12, 'h', 12],
      [30, 'minutes', 0.5],
      [1, 'w', 168],
    ] as const) {
      expect(
        brief(sla({ value, unit, element: 's.p.orders.updated_at' }).rules),
      ).toEqual([
        [
          'updated_at-latency',
          'updated_at',
          'dataFreshness',
          'mustBeLessOrEqualTo',
          hours,
          {},
        ],
      ]);
    }
    expect(
      sla({ value: 1, unit: 'd', element: 'orders.a, b' }).rules.map(
        (r) => r.columnName,
      ),
    ).toEqual(['a', 'b']);
  });

  it('knows a column with a dot in its name', () => {
    const { rules, skipped } = plan(
      { name: 'orders', properties: [{ name: 'meta.updated' }] },
      {
        slaProperties: [
          { property: 'latency', value: 1, unit: 'h', element: 'meta.updated' },
          {
            property: 'latency',
            value: 2,
            unit: 'h',
            element: 'orders.meta.updated',
          },
        ],
      },
    );
    expect(skipped).toEqual([]);
    expect(rules.map((r) => [r.columnName, r.threshold])).toEqual([
      ['meta.updated', 1],
      ['meta.updated', 2],
    ]);
  });

  it('says why it cannot be checked', () => {
    expect(sla({ value: 24, unit: 'h' }).skipped[0].reason).toMatch(
      /names no element/,
    );
    expect(
      sla({ value: 1, unit: 'm', element: 'a' }).skipped[0].reason,
    ).toMatch(/unit m/);
    expect(
      sla({ value: 'soon', unit: 'h', element: 'a' }).skipped[0].reason,
    ).toMatch(/not a number/);
    expect(
      sla({ value: 1, unit: 'h', element: 'other.a' }).skipped[0].reason,
    ).toMatch(/other\.a/);
  });
});

describe('what an export promises', () => {
  const rule = (over: Partial<ContractRule>): ContractRule => ({
    key: 'r',
    name: 'R',
    description: null,
    columnName: 'email',
    dimension: 'completeness',
    type: 'library',
    metric: 'nullValues',
    arguments: {},
    operator: 'mustBe',
    threshold: 0,
    unit: 'rows',
    severity: 'HIGH',
    businessImpact: null,
    schedule: null,
    ...over,
  });
  const contract = (rules: ContractRule[]) => {
    const column = (name: string, type: string) => ({
      name,
      type,
      businessName: null,
      description: null,
      classification: null,
      criticalDataElement: false,
      termKey: null,
      access: 'clear' as const,
      maskKind: null,
      accessFromClassification: true,
    });
    const input: ContractInput = {
      id: 'c',
      version: '1.0.0',
      name: 'orders',
      domain: null,
      status: 'active',
      description: null,
      usage: null,
      limitations: null,
      legalBasis: null,
      retention: null,
      terms: [],
      members: [],
      table: 's.p.orders',
      physicalName: 'orders',
      columns: [column('email', 'VARCHAR'), column('updated_at', 'TIMESTAMP')],
      rules,
      qualityScore: null,
      url: null,
    };
    return parse(stringify(toContract(input))) as Record<string, any>;
  };

  const every: Record<string, ContractRule> = {
    nulls: rule({ key: 'nulls' }),
    percent: rule({
      key: 'percent',
      unit: 'percent',
      operator: 'mustBeLessThan',
      threshold: 0.5,
    }),
    missing: rule({
      key: 'missing',
      metric: 'missingValues',
      arguments: { missingValues: ['', 'N/A'] },
    }),
    allowed: rule({
      key: 'allowed',
      metric: 'invalidValues',
      arguments: { validValues: ['a', 2] },
    }),
    pattern: rule({
      key: 'pattern',
      metric: 'invalidValues',
      arguments: { pattern: '^x' },
    }),
    unique: rule({ key: 'unique', metric: 'duplicateValues' }),
    pair: rule({
      key: 'pair',
      columnName: null,
      metric: 'duplicateValues',
      arguments: { properties: ['email', 'updated_at'] },
    }),
    rows: rule({
      key: 'rows',
      columnName: null,
      metric: 'rowCount',
      operator: 'mustBeBetween',
      threshold: [1, 5],
    }),
    fresh: rule({
      key: 'fresh',
      columnName: 'updated_at',
      metric: 'dataFreshness',
      operator: 'mustBeLessOrEqualTo',
      threshold: 24,
      unit: 'hours',
    }),
    scanned: rule({
      key: 'scanned',
      columnName: null,
      type: 'metadata',
      metric: 'freshness',
      operator: 'mustBeLessOrEqualTo',
      threshold: 24,
      unit: 'hours',
    }),
    findings: rule({
      key: 'findings',
      columnName: null,
      type: 'detector',
      metric: 'openFindings',
      arguments: { detectorType: 'PII' },
      unit: 'findings',
    }),
    query: rule({
      key: 'query',
      type: 'sql',
      metric: 'query',
      arguments: { query: 'SELECT COUNT(*) FROM {object}' },
      unit: 'value',
    }),
  };

  it.each(Object.keys(every))(
    'a %s rule is valid ODCS and comes back as it was',
    (name) => {
      const written = contract([every[name]]);
      expect(validateOdcs(written)).toEqual([]);
      const back = fromContract(written);
      expect(back.skipped).toEqual([]);
      expect(back.rules).toHaveLength(1);
      expect(back.rules[0]).toMatchObject({
        key: name,
        type: every[name].type,
        metric: every[name].metric,
        columnName: every[name].columnName,
        operator: every[name].operator,
        threshold: every[name].threshold,
        arguments: every[name].arguments,
      });
    },
  );

  it('brings all of them back together', () => {
    const back = fromContract(contract(Object.values(every)));
    expect(back.skipped).toEqual([]);
    expect(back.rules.map((r) => r.key).sort()).toEqual(
      Object.keys(every).sort(),
    );
  });

  it('writes a range of one number as that number', () => {
    const written = contract([
      rule({
        columnName: null,
        metric: 'rowCount',
        operator: 'mustBeBetween',
        threshold: [5, 5],
      }),
    ]);
    expect(validateOdcs(written)).toEqual([]);
    expect(written.schema[0].quality[0]).toMatchObject({ mustBe: 5 });
    expect(written.schema[0].quality[0]).not.toHaveProperty('mustBeBetween');
  });

  it('calls latency the age of the data, never of the scan', () => {
    expect(contract([every.scanned]).slaProperties).toBeUndefined();
    expect(contract([every.fresh]).slaProperties).toEqual([
      expect.objectContaining({
        property: 'latency',
        value: 24,
        unit: 'h',
        element: 'updated_at',
      }),
    ]);
  });

  it('says on the column what its rules hold it to, unless they are off', () => {
    const email = (rules: ContractRule[]) =>
      contract(rules).schema[0].properties[0] as Record<string, unknown>;
    expect(email([every.nulls, every.unique, every.allowed])).toMatchObject({
      required: true,
      unique: true,
      enum: [{ value: 'a' }, { value: 2 }],
    });
    for (const rules of [
      [every.percent],
      [{ ...every.nulls, enabled: false }],
      [every.pattern],
    ]) {
      const column = email(rules);
      expect(column).not.toHaveProperty('required');
      expect(column).not.toHaveProperty('enum');
    }
  });
});

describe('sameCheck', () => {
  const check = {
    type: 'library',
    metric: 'nullValues',
    columnName: 'email',
    operator: 'mustBe',
    threshold: 0,
    unit: 'rows',
    arguments: {},
  };

  it('is about what is measured and allowed, not its name', () => {
    expect(sameCheck(check, { ...check, key: 'other', name: 'Other' })).toBe(
      true,
    );
    // None is none, in rows or in percent.
    expect(sameCheck(check, { ...check, unit: 'percent' })).toBe(true);
    expect(sameCheck(check, { ...check, columnName: 'iban' })).toBe(false);
    expect(
      sameCheck(
        { ...check, threshold: 5 },
        { ...check, threshold: 5, unit: 'percent' },
      ),
    ).toBe(false);
    expect(sameCheck(check, { ...check, arguments: { pattern: 'x' } })).toBe(
      false,
    );
  });
});
