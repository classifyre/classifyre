import { parse, stringify } from 'yaml';
import { validateOdcs } from '../standards/bitol';
import { fromContract, logicalType, toContract } from './odcs';
import { compileQuality, ident, literal, readCsvRow } from './quality-sql';
import { RuleError, validateRule, validSchedule } from './quality-rules';
import { dueRules } from './quality.worker';

describe('whole-table quality rules (GOV G-4)', () => {
  it('compiles every rule of a table into one SELECT', () => {
    const compiled = compileQuality(
      'shop.public.orders',
      ['id', 'email', 'status'],
      [
        {
          id: 'a',
          type: 'library',
          metric: 'nullValues',
          columnName: 'email',
          arguments: {},
        },
        {
          id: 'b',
          type: 'library',
          metric: 'invalidValues',
          columnName: 'status',
          arguments: { validValues: ['open', "it's"], pattern: '^[a-z]+$' },
        },
        {
          id: 'c',
          type: 'library',
          metric: 'duplicateValues',
          columnName: 'id',
          arguments: {},
        },
        {
          id: 'd',
          type: 'library',
          metric: 'duplicateValues',
          columnName: null,
          arguments: { properties: ['id', 'email'] },
        },
        {
          id: 'e',
          type: 'sql',
          metric: 'query',
          columnName: 'email',
          arguments: {
            query: "SELECT COUNT(*) FROM {object} WHERE {property} LIKE '%@%'",
          },
        },
        {
          id: 'f',
          type: 'library',
          metric: 'nullValues',
          columnName: 'gone',
          arguments: {},
        },
      ],
    );
    expect(compiled.sql).toBe(
      'SELECT COUNT(*) AS q__rows, ' +
        'COALESCE(SUM(CASE WHEN "email" IS NULL THEN 1 ELSE 0 END), 0) AS q_0, ' +
        `COALESCE(SUM(CASE WHEN "status" IS NOT NULL AND (NOT CAST("status" AS VARCHAR) IN ('open', 'it''s') OR NOT REGEXP_MATCHES(CAST("status" AS VARCHAR), '^[a-z]+$')) THEN 1 ELSE 0 END), 0) AS q_1, ` +
        'COUNT("id") - COUNT(DISTINCT "id") AS q_2, ' +
        'COUNT(*) - (SELECT COUNT(*) FROM (SELECT DISTINCT "id", "email" FROM shop.public.orders) AS q__distinct) AS q_3, ' +
        `(SELECT COUNT(*) FROM shop.public.orders WHERE "email" LIKE '%@%') AS q_4 ` +
        'FROM shop.public.orders',
    );
    expect(compiled.aliases.get('e')).toBe('q_4');
    expect(compiled.errors.get('f')).toMatch(/no column gone/);
  });

  it('quotes names and literals', () => {
    expect(ident('a"b')).toBe('"a""b"');
    expect(literal("o'k")).toBe("'o''k'");
    expect(literal(3)).toBe('3');
  });

  it('reads the job CSV', () => {
    const row = readCsvRow('q__rows,q_0,q_1\n120,3,\n');
    expect(row.get('q__rows')).toBe(120);
    expect(row.get('q_0')).toBe(3);
    expect(row.get('q_1')).toBeNull();
    expect(readCsvRow('').size).toBe(0);
  });

  it('validates library and sql rules', () => {
    const nulls = validateRule({
      name: 'Email filled',
      type: 'library',
      metric: 'nullValues',
      columnName: 'email',
      dimension: 'completeness',
      operator: 'mustBeLessThan',
      threshold: 5,
      unit: 'percent',
      schedule: 'daily',
    });
    expect(nulls).toMatchObject({ unit: 'percent', schedule: '0 6 * * *' });
    expect(() =>
      validateRule({ ...nulls, columnName: null, unit: 'percent' }),
    ).toThrow(/one column/);
    expect(() =>
      validateRule({
        name: 'Bad',
        type: 'library',
        metric: 'invalidValues',
        columnName: 'status',
        dimension: 'conformity',
        operator: 'mustBe',
        threshold: 0,
      }),
    ).toThrow(/validValues or arguments.pattern/);
    expect(() =>
      validateRule({
        name: 'Two',
        type: 'sql',
        metric: 'query',
        dimension: 'accuracy',
        operator: 'mustBe',
        threshold: 0,
        arguments: { query: 'SELECT 1; DROP TABLE x' },
      }),
    ).toThrow(RuleError);
    expect(() =>
      validateRule({
        name: 'Fresh',
        type: 'metadata',
        metric: 'rowCount',
        dimension: 'completeness',
        operator: 'mustBe',
        threshold: 1,
        unit: 'percent',
      }),
    ).toThrow(/percent/);
  });

  it('accepts schedules at most hourly', () => {
    expect(validSchedule(null)).toBeNull();
    expect(validSchedule('hourly')).toBe('0 * * * *');
    expect(validSchedule('15 2 * * *')).toBe('15 2 * * *');
    expect(() => validSchedule('*/5 * * * *')).toThrow(/at most hourly/);
    expect(() => validSchedule('daily please')).toThrow(RuleError);
    // It would never run, and nobody would notice.
    for (const never of [
      '0 30 * * *',
      '0 6 32 * *',
      '0 6 * 13 *',
      '0 6 * * MON-FRI',
      '0 0 30 2 *',
    ])
      expect(() => validSchedule(never)).toThrow(/never runs/);
    expect(validSchedule('0 6-18/2 1,15 * 1-5')).toBe('0 6-18/2 1,15 * 1-5');
  });

  it('finds the rules that came due since they last ran', () => {
    const now = new Date('2026-11-12T06:03:00Z');
    const due = dueRules(
      [
        { id: 'a', schedule: '0 6 * * *', lastScheduledAt: null },
        {
          id: 'b',
          schedule: '0 6 * * *',
          lastScheduledAt: new Date('2026-11-12T06:00:00Z'),
        },
        { id: 'c', schedule: '0 7 * * *', lastScheduledAt: null },
        { id: 'd', schedule: null, lastScheduledAt: null },
      ],
      now,
    );
    expect(due.map((r) => [r.id, r.at.toISOString()])).toEqual([
      ['a', '2026-11-12T06:00:00.000Z'],
    ]);
  });
});

describe('ODCS contracts (GOV §5.5)', () => {
  const input = {
    id: 'asset:1',
    version: '1.4.0',
    name: 'orders',
    domain: 'shop',
    status: 'active',
    description: 'Orders, one row each.',
    usage: null,
    limitations: 'No refunds.',
    legalBasis: 'CONTRACT',
    retention: '10 y',
    terms: ['customer-order'],
    members: [
      {
        username: 'ann@example.org',
        name: 'Ann',
        role: 'owner' as const,
        dateIn: '2026-11-01T00:00:00.000Z',
      },
      { username: '/finance', name: 'finance', role: 'steward' as const },
      {
        username: 'old@example.org',
        role: 'owner' as const,
        dateOut: '2026-10-01T00:00:00.000Z',
      },
    ],
    table: 'shop.public.orders',
    physicalName: 'orders',
    columns: [
      {
        name: 'email',
        type: 'VARCHAR',
        businessName: 'Customer e-mail',
        description: null,
        classification: 'personal',
        criticalDataElement: true,
        termKey: 'email-address',
        access: 'mask' as const,
        maskKind: 'hash' as const,
        accessFromClassification: false,
      },
      {
        name: 'id',
        type: 'BIGINT',
        businessName: null,
        description: null,
        classification: null,
        criticalDataElement: false,
        termKey: null,
        access: 'clear' as const,
        maskKind: null,
        accessFromClassification: true,
      },
    ],
    rules: [
      {
        key: 'email-filled',
        name: 'Email filled',
        description: null,
        columnName: 'email',
        dimension: 'completeness',
        type: 'library',
        metric: 'nullValues',
        arguments: {},
        operator: 'mustBeLessThan',
        threshold: 5,
        unit: 'percent',
        severity: 'HIGH',
        businessImpact: null,
        schedule: '0 6 * * *',
      },
      {
        key: 'no-pii-notes',
        name: 'No PII',
        description: null,
        columnName: null,
        dimension: 'conformity',
        type: 'detector',
        metric: 'openFindings',
        arguments: { detectorType: 'PII' },
        operator: 'mustBe',
        threshold: 0,
        unit: 'findings',
        severity: 'MEDIUM',
        businessImpact: null,
        schedule: null,
      },
      {
        key: 'fresh',
        name: 'Fresh',
        description: null,
        columnName: null,
        dimension: 'timeliness',
        type: 'metadata',
        metric: 'freshness',
        arguments: {},
        operator: 'mustBeLessOrEqualTo',
        threshold: 24,
        unit: 'hours',
        severity: 'LOW',
        businessImpact: null,
        schedule: null,
      },
    ],
    qualityScore: 80,
    url: null,
  };

  it('writes a v3.2 contract with team, schema, quality and SLA', () => {
    const contract = toContract(input) as Record<string, any>;
    expect(contract).toMatchObject({
      apiVersion: 'v3.2.0',
      kind: 'DataContract',
      status: 'active',
      description: {
        purpose: 'Orders, one row each.',
        limitations: 'No refunds.',
      },
      authoritativeDefinitions: [{ url: 'term://glossary/customer-order' }],
    });
    expect(contract.team.members).toHaveLength(3);
    const email = contract.schema[0].properties[0];
    expect(email).toMatchObject({
      name: 'email',
      logicalType: 'string',
      businessName: 'Customer e-mail',
      classification: 'personal',
      criticalDataElement: true,
      quality: [
        {
          id: 'email-filled',
          type: 'library',
          metric: 'nullValues',
          mustBeLessThan: 5,
          unit: 'percent',
          scheduler: 'cron',
        },
      ],
    });
    expect(contract.schema[0].quality[0]).toMatchObject({
      type: 'custom',
      engine: 'classifyre',
      implementation: expect.stringContaining('"mustBe":0'),
    });
    expect(contract.slaProperties).toEqual([
      expect.objectContaining({ property: 'retention', value: '10 y' }),
    ]);
  });

  it('writes what the official ODCS v3.2.0 schema accepts', () => {
    const server = {
      host: 'sql.example.com',
      port: 5432,
      database: 'acme',
      schema: 'products.eu_commercial',
    };
    expect(validateOdcs(parse(stringify(toContract(input))))).toEqual([]);
    expect(validateOdcs(toContract({ ...input, server }))).toEqual([]);
    expect(
      validateOdcs(toContract({ ...input, members: [], rules: [], terms: [] })),
    ).toEqual([]);
  });

  it('still reads contracts whose own checks keep the comparison outside', () => {
    const plan = fromContract({
      kind: 'DataContract',
      schema: [
        {
          quality: [
            {
              id: 'fresh',
              type: 'custom',
              engine: 'classifyre',
              mustBeLessThan: 24,
              implementation: '{"type":"metadata","metric":"freshness"}',
            },
          ],
        },
      ],
    });
    expect(plan.rules[0]).toMatchObject({
      type: 'metadata',
      metric: 'freshness',
      operator: 'mustBeLessThan',
      threshold: 24,
    });
  });

  it('reads back what it wrote, through YAML', () => {
    const plan = fromContract(parse(stringify(toContract(input))));
    expect(plan.status).toBe('active');
    expect(plan.description).toBe('Orders, one row each.');
    expect(plan.members).toEqual([
      { username: 'ann@example.org', role: 'OWNER' },
      { username: '/finance', role: 'STEWARD' },
    ]);
    expect(plan.columns[0]).toMatchObject({
      name: 'email',
      businessName: 'Customer e-mail',
      classification: 'personal',
      criticalDataElement: true,
      termKey: 'email-address',
      access: 'mask',
      maskKind: 'hash',
    });
    // A policy that follows the classification stays that way.
    expect(plan.columns[1]).toMatchObject({
      name: 'id',
      access: null,
      maskKind: null,
    });
    expect(
      plan.rules.map((r) => [r.key, r.type, r.metric, r.columnName]),
    ).toEqual([
      ['no-pii-notes', 'detector', 'openFindings', null],
      ['fresh', 'metadata', 'freshness', null],
      ['email-filled', 'library', 'nullValues', 'email'],
    ]);
    expect(plan.rules.map((r) => [r.operator, r.threshold])).toEqual([
      ['mustBe', 0],
      ['mustBeLessOrEqualTo', 24],
      ['mustBeLessThan', 5],
    ]);
    expect(plan.legalBasis).toBe('CONTRACT');
    expect(plan.skipped).toEqual([]);
  });

  it('writes column access as custom properties (DQ §5.8)', () => {
    const contract = toContract(input) as Record<string, any>;
    const [email, id] = contract.schema[0].properties;
    expect(email.customProperties).toEqual([
      { property: 'access', value: 'mask' },
      { property: 'maskKind', value: 'hash' },
      { property: 'accessFrom', value: 'steward' },
    ]);
    expect(id.customProperties).toEqual([
      { property: 'access', value: 'clear' },
      { property: 'accessFrom', value: 'classification' },
    ]);
  });

  it('reads column access, and skips what it does not know', () => {
    const prop = (name: string, custom: unknown[]) => ({
      name,
      customProperties: custom,
    });
    const plan = fromContract({
      kind: 'DataContract',
      schema: [
        {
          name: 't',
          properties: [
            prop('a', [{ property: 'access', value: 'Hide' }]),
            prop('b', [
              { property: 'access', value: 'mask' },
              { property: 'maskKind', value: 'rot13' },
            ]),
            prop('c', [{ property: 'access', value: 'shown' }]),
            prop('d', [{ property: 'access', value: 'mask' }]),
            prop('e', []),
          ],
        },
      ],
    });
    expect(
      plan.columns.map(({ name, access, maskKind }) => [
        name,
        access,
        maskKind,
      ]),
    ).toEqual([
      ['a', 'hide', null],
      ['b', undefined, undefined],
      ['c', undefined, undefined],
      ['d', 'mask', null],
      ['e', undefined, undefined],
    ]);
    expect(plan.skipped.map((s) => s.path)).toEqual([
      'schema[0].properties[1].customProperties.maskKind',
      'schema[0].properties[2].customProperties.access',
    ]);
  });

  it('skips what it cannot evaluate, and says why', () => {
    const plan = fromContract({
      kind: 'DataContract',
      team: { members: [{ username: 'x', role: 'analyst' }] },
      schema: [
        {
          name: 't',
          quality: [
            { id: 'sodacheck', type: 'custom', engine: 'soda', mustBe: 0 },
            { id: 'nocompare', type: 'library', metric: 'rowCount' },
          ],
        },
        { name: 'second' },
      ],
    });
    expect(plan.skipped.map((s) => s.reason)).toEqual([
      'Needs a username and the role owner, steward or custodian.',
      'Only the first object applies: this contract describes one table.',
      'sodacheck: engine soda is not evaluated here.',
      'nocompare: no mustBe… comparison.',
    ]);
    expect(() => fromContract({ kind: 'Nope' })).toThrow(/DataContract/);
  });

  it('maps types to ODCS logical types', () => {
    expect(
      [
        'BIGINT',
        'double',
        'BOOLEAN',
        'TIMESTAMP WITH TIME ZONE',
        'date',
        'STRUCT(a INT)',
        'VARCHAR[]',
        'long',
      ].map(logicalType),
    ).toEqual([
      'integer',
      'number',
      'boolean',
      'timestamp',
      'date',
      'object',
      'array',
      'integer',
    ]);
  });
});
