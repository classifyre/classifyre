import {
  buildOdpsManifest,
  parseOdpsYaml,
  serializeOdpsYaml,
} from './data-products-odps';

describe('Bitol ODPS v1.0 <-> ODCS interop', () => {
  it('round-trips a multi-port Data Product manifest with ODCS contractIds', () => {
    const manifest = buildOdpsManifest({
      id: '9c4d1f2e-6a8b-4d7c-9e1a-2f5b8c3d0e41',
      slug: 'eu_commercial',
      name: 'EU Commercial Reporting',
      domain: 'finance',
      lifecycleStatus: 'active',
      badge: 'certified',
      healthStatus: 'healthy',
      version: '1.2.0',
      description: 'Consolidated EU orders and masked customer dimension.',
      intendedAudience: 'Controlling and BI analysts',
      slaMetadata: { supportChannel: '#data-finance' },
      tags: ['certified', 'power-bi'],
      ownerName: 'Anna Bauer',
      stewardNames: ['Markus Huber'],
      inputPorts: [
        {
          id: 'ip-1',
          name: 'postgres_erp.public.orders',
          inputKind: 'catalog_asset',
          sourceAssetId: '11111111-aaaa-4bbb-8ccc-000000000001',
        },
      ],
      outputPorts: [
        {
          id: 'op-1',
          portName: 'orders',
          displayName: 'EU Orders',
          description: 'Live zero-copy orders',
          portType: 'live_sql',
          revision: 3,
          backingAssetId: '22222222-aaaa-4bbb-8ccc-000000000001',
          sqlDefinition:
            'SELECT order_id, amount FROM postgres_erp.public.orders',
        },
        {
          id: 'op-2',
          portName: 'cost_centers',
          displayName: 'Cost Centers',
          description: 'Directly published finance table',
          portType: 'governed_table',
          revision: 1,
          backingAssetId: '22222222-aaaa-4bbb-8ccc-000000000002',
          sourceAssetSqlName: 'postgres_erp.public.cost_centers',
          selectedColumns: ['code', 'name'],
        },
      ],
    });

    expect(manifest.apiVersion).toBe('v1.0.0');
    expect(manifest.kind).toBe('DataProduct');
    expect(manifest.outputPorts[0].server.schema).toBe(
      'products.eu_commercial',
    );
    expect(manifest.outputPorts[0].contractId).toBe(
      '22222222-aaaa-4bbb-8ccc-000000000001',
    );

    const yaml = serializeOdpsYaml(manifest);
    const parsed = parseOdpsYaml(yaml);
    expect(parsed.name).toBe('EU Commercial Reporting');
    expect(parsed.slug).toBe('eu_commercial');
    expect(parsed.domain).toBe('finance');
    expect(parsed.supportChannel).toBe('#data-finance');
    expect(parsed.outputPorts).toHaveLength(2);
    expect(parsed.outputPorts[0]).toMatchObject({
      portName: 'orders',
      portType: 'live_sql',
      sqlDefinition: 'SELECT order_id, amount FROM postgres_erp.public.orders',
    });
    expect(parsed.outputPorts[1]).toMatchObject({
      portName: 'cost_centers',
      portType: 'governed_table',
      sourceAssetSqlName: 'postgres_erp.public.cost_centers',
      selectedColumns: ['code', 'name'],
    });
  });

  it('rejects non-DataProduct kinds or missing names', () => {
    expect(() => parseOdpsYaml('kind: SomethingElse\nname: Foo')).toThrow(
      /Expected kind: DataProduct/,
    );
    expect(() => parseOdpsYaml('kind: DataProduct\ndomain: sales')).toThrow(
      /missing a required "name"/,
    );
  });
});
