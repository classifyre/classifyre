import { parse, stringify } from 'yaml';
import { validateOdps } from '../standards/bitol';
import {
  buildOdpsManifest,
  parseOdpsYaml,
  serializeOdpsYaml,
} from './data-products-odps';

const input = (): Parameters<typeof buildOdpsManifest>[0] => ({
  id: '0f1c2d3e-0000-4000-8000-000000000001',
  slug: 'eu_commercial',
  name: 'EU Commercial',
  domains: ['Finance', 'Sales'],
  lifecycleStatus: 'active',
  badge: 'certified',
  healthStatus: 'healthy',
  version: '1.2.0',
  description: 'Orders of the EU shops.',
  intendedAudience: 'Finance analysts',
  supportChannel: 'https://acme.slack.com/archives/C1',
  guidance: {
    instructions: 'Amounts are gross.',
    constraints: ['Do not join on email.'],
  },
  tags: ['eu'],
  owner: { ref: 'user:olga', name: 'Olga' },
  stewards: [{ ref: 'user:stan', name: 'Stan' }],
  url: 'https://classifyre.example.com/acme/data-products/p1',
  inputPorts: [
    { id: 'ip1', name: 'erp.public.orders', contractId: 'asset:orders' },
  ],
  outputPorts: [
    {
      id: 'op1',
      portName: 'orders',
      displayName: 'Orders',
      description: 'One row per order.',
      revision: 3,
      contractId: 'classifyre://products/eu_commercial/orders',
      inputContracts: [{ id: 'asset:orders', version: '1.4.0' }],
      sampleQueries: [
        {
          title: 'How many orders?',
          sql: 'SELECT count(*) FROM products.eu_commercial.orders',
        },
      ],
      sqlDefinition: 'SELECT id FROM erp.public.orders',
    },
  ],
});

describe('Bitol ODPS v1.1.0', () => {
  it('exports a document the official schema accepts', () => {
    const manifest = buildOdpsManifest(input());
    expect(validateOdps(parse(serializeOdpsYaml(manifest)))).toEqual([]);
    expect(manifest.apiVersion).toBe('v1.1.0');
    expect(manifest.outputPorts[0].context?.verifiedStatements).toHaveLength(1);
    expect(manifest.managementPorts?.map((p) => p.content)).toEqual([
      'discoverability',
      'observability',
      'control',
    ]);
  });

  it.each([
    [
      'a proposal without ports',
      { lifecycleStatus: 'proposed', outputPorts: [], inputPorts: [] },
    ],
    ['a deprecated product', { lifecycleStatus: 'deprecated' }],
    ['a support channel without an address', { supportChannel: '#data-help' }],
    ['a support mailbox', { supportChannel: 'data@example.com' }],
    [
      'next to nothing',
      {
        description: '',
        intendedAudience: '',
        supportChannel: null,
        guidance: {},
        tags: [],
        stewards: [],
        url: null,
      },
    ],
  ])('stays valid for %s', (_name, over) => {
    expect(validateOdps(buildOdpsManifest({ ...input(), ...over }))).toEqual(
      [],
    );
  });

  it.each([
    ['https://acme.slack.com/archives/C1', 'slack'],
    ['https://teams.microsoft.com/l/channel/1', 'teams'],
    ['https://example.com/?next=slack.com', 'other'],
    ['https://slack.com.example.com/', 'other'],
  ])('names the tool behind %s', (supportChannel, tool) => {
    const text = serializeOdpsYaml(
      buildOdpsManifest({ ...input(), supportChannel }),
    );
    expect(text).toMatch(new RegExp(`tool: ${tool}\\b`));
  });

  it('round-trips what Classifyre knows', () => {
    const parsed = parseOdpsYaml(serializeOdpsYaml(buildOdpsManifest(input())));
    expect(parsed).toMatchObject({
      name: 'EU Commercial',
      slug: 'eu_commercial',
      domains: ['Finance', 'Sales'],
      description: 'Orders of the EU shops.',
      intendedAudience: 'Finance analysts',
      supportChannel: 'https://acme.slack.com/archives/C1',
      guidance: input().guidance,
      tags: ['eu'],
      problems: [],
      warnings: [],
      outputPorts: [
        {
          portName: 'orders',
          displayName: 'Orders',
          description: 'One row per order.',
          sqlDefinition: 'SELECT id FROM erp.public.orders',
          sampleQueries: input().outputPorts[0].sampleQueries,
        },
      ],
    });
    const plain = parseOdpsYaml(
      serializeOdpsYaml(
        buildOdpsManifest({ ...input(), supportChannel: '#data-help' }),
      ),
    );
    expect(plain.supportChannel).toBe('#data-help');
  });

  it('round-trips an external product: its table, columns and where it is built', () => {
    const external = {
      ...input(),
      buildKind: 'external',
      outputPorts: [
        {
          ...input().outputPorts[0],
          sqlDefinition: 'SELECT "id", "total" FROM erp.public.orders',
          external: {
            targetTable: 'erp.public.orders',
            columns: ['id', 'total'],
            transformationUrl: 'https://git.example/dbt/models/orders.sql',
          },
        },
      ],
    };
    const manifest = buildOdpsManifest(external);
    expect(validateOdps(manifest)).toEqual([]);
    expect(manifest.outputPorts[0]).toMatchObject({
      authoritativeDefinitions: [
        {
          type: 'transformationImplementation',
          url: 'https://git.example/dbt/models/orders.sql',
        },
      ],
    });
    const parsed = parseOdpsYaml(serializeOdpsYaml(manifest));
    expect(parsed.buildKind).toBe('external');
    expect(parsed.outputPorts[0]?.external).toEqual({
      targetTable: 'erp.public.orders',
      columns: ['id', 'total'],
      transformationUrl: 'https://git.example/dbt/models/orders.sql',
    });
    expect(
      parseOdpsYaml(serializeOdpsYaml(buildOdpsManifest(input()))).buildKind,
    ).toBe('live_sql');
  });

  it('says where a document breaks the standard', () => {
    const doc = {
      ...buildOdpsManifest(input()),
      team: [{ username: 'olga' }],
    };
    expect(parseOdpsYaml(stringify(doc)).problems.join()).toMatch(/team/);
  });

  it('rejects non-DataProduct kinds and missing names', () => {
    expect(() => parseOdpsYaml('kind: DataContract\nname: x')).toThrow(
      /DataProduct/,
    );
    expect(() => parseOdpsYaml('kind: DataProduct')).toThrow(/name/);
    expect(() => parseOdpsYaml('- a')).toThrow(/mapping/);
  });
});
