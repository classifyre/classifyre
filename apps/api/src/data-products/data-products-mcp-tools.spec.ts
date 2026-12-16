import { z } from 'zod';
import type { Principal } from '../identity/identity.service';
import {
  DATA_PRODUCT_MCP_TOOL_NAMES,
  registerDataProductMcpTools,
} from './data-products-mcp-tools';
import type { DataProductsService } from './data-products.service';

type RegisteredTool = {
  schema?: Record<string, z.ZodTypeAny>;
  readOnly: boolean;
  run: (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    isError?: boolean;
  }>;
};

function register(
  service?: Partial<
    Pick<
      DataProductsService,
      | 'list'
      | 'get'
      | 'usesOf'
      | 'previewPort'
      | 'create'
      | 'addOutputPort'
      | 'requestAccess'
      | 'exportOdps'
    >
  >,
  principal: Principal = {
    kind: 'person',
    ref: 'user:1',
  } as unknown as Principal,
) {
  const tools = new Map<string, RegisteredTool>();
  registerDataProductMcpTools(
    {
      registerTool: (name, config, cb) => {
        tools.set(name, {
          schema: config.inputSchema,
          readOnly: config.annotations?.readOnlyHint === true,
          run: cb,
        });
      },
    },
    service as DataProductsService | undefined,
    () => principal,
  );
  return { tools, principal };
}

describe('data-products MCP tools', () => {
  it('registers exactly DATA_PRODUCT_MCP_TOOL_NAMES with expected readOnly hints', () => {
    const { tools } = register({});
    expect([...tools.keys()].sort()).toEqual(
      [...DATA_PRODUCT_MCP_TOOL_NAMES].sort(),
    );
    expect(tools.get('list_data_products')!.readOnly).toBe(true);
    expect(tools.get('get_data_product')!.readOnly).toBe(true);
    expect(tools.get('list_data_product_uses')!.readOnly).toBe(true);
    expect(tools.get('preview_data_product_port')!.readOnly).toBe(true);
    expect(tools.get('export_data_product_odps')!.readOnly).toBe(true);
    expect(tools.get('create_data_product')!.readOnly).toBe(false);
    expect(tools.get('add_data_product_output_port')!.readOnly).toBe(false);
    expect(tools.get('request_data_product_access')!.readOnly).toBe(false);
  });

  it('validates input schemas for enums and UUIDs', () => {
    const { tools } = register({});
    const listSchema = z.object(tools.get('list_data_products')!.schema);
    expect(
      listSchema.safeParse({ badge: 'certified', health: 'healthy' }).success,
    ).toBe(true);
    expect(listSchema.safeParse({ badge: 'gold' }).success).toBe(false);

    const usesSchema = z.object(tools.get('list_data_product_uses')!.schema);
    expect(
      usesSchema.safeParse({
        scopeType: 'asset',
        scopeId: '00000000-0000-4000-8000-000000000001',
      }).success,
    ).toBe(true);
    expect(
      usesSchema.safeParse({ scopeType: 'workspace', scopeId: 'not-a-uuid' })
        .success,
    ).toBe(false);
  });

  it('delegates all 8 tools to DataProductsService and returns JSON payloads', async () => {
    const list = jest
      .fn()
      .mockResolvedValue([{ id: 'dp-1', slug: 'eu_sales' }]);
    const get = jest.fn().mockResolvedValue({ id: 'dp-1', slug: 'eu_sales' });
    const usesOf = jest.fn().mockResolvedValue([{ dataProductId: 'dp-1' }]);
    const previewPort = jest
      .fn()
      .mockResolvedValue({ canPublish: true, columns: [] });
    const create = jest.fn().mockResolvedValue({ id: 'dp-2', slug: 'crm' });
    const addOutputPort = jest
      .fn()
      .mockResolvedValue({ id: 'dp-2', outputPorts: [] });
    const requestAccess = jest
      .fn()
      .mockResolvedValue({ id: 'req-1', status: 'PENDING' });
    const exportOdps = jest
      .fn()
      .mockResolvedValue({ yaml: 'apiVersion: v1.0.0' });

    const { tools, principal } = register({
      list,
      get,
      usesOf,
      previewPort,
      create,
      addOutputPort,
      requestAccess,
      exportOdps,
    });

    const listRes = await tools.get('list_data_products')!.run({
      domain: 'sales',
      badge: 'certified',
      health: 'healthy',
      q: 'eu',
    });
    expect(list).toHaveBeenCalledWith({
      domain: 'sales',
      badge: 'certified',
      health: 'healthy',
      q: 'eu',
    });
    expect(JSON.parse(listRes.content[0].text)).toEqual({
      count: 1,
      dataProducts: [{ id: 'dp-1', slug: 'eu_sales' }],
    });

    await tools.get('get_data_product')!.run({ id: 'eu_sales' });
    expect(get).toHaveBeenCalledWith('eu_sales');

    await tools.get('list_data_product_uses')!.run({
      scopeType: 'asset',
      scopeId: '00000000-0000-0000-0000-000000000001',
    });
    expect(usesOf).toHaveBeenCalledWith(
      'asset',
      '00000000-0000-0000-0000-000000000001',
    );

    await tools.get('preview_data_product_port')!.run({
      portType: 'live_sql',
      sqlDefinition: 'SELECT id FROM erp.public.orders',
      owningGroupId: 'grp-data',
    });
    expect(previewPort).toHaveBeenCalledWith({
      portType: 'live_sql',
      sqlDefinition: 'SELECT id FROM erp.public.orders',
      sourceAssetId: undefined,
      selectedColumns: undefined,
      owningGroupId: 'grp-data',
    });

    await tools.get('create_data_product')!.run({
      name: 'CRM Safe',
      domain: 'sales',
      owningGroupId: 'grp-data',
      audienceGroupIds: ['grp-analysts'],
      portName: 'customers',
      sqlDefinition: 'SELECT id FROM crm.public.customers',
    });
    expect(create).toHaveBeenCalledWith(principal, {
      name: 'CRM Safe',
      slug: undefined,
      domain: 'sales',
      description: undefined,
      owningGroupId: 'grp-data',
      audience: [{ groupId: 'grp-analysts', role: 'data-reader' }],
      initialPort: {
        portName: 'customers',
        portType: 'live_sql',
        sqlDefinition: 'SELECT id FROM crm.public.customers',
        sourceAssetId: undefined,
        selectedColumns: undefined,
      },
    });

    await tools.get('add_data_product_output_port')!.run({
      dataProductId: 'dp-2',
      portName: 'orders',
      sourceAssetId: '00000000-0000-0000-0000-000000000009',
      selectedColumns: ['id', 'total'],
    });
    expect(addOutputPort).toHaveBeenCalledWith(principal, 'dp-2', {
      portName: 'orders',
      displayName: undefined,
      description: undefined,
      portType: 'governed_table',
      sqlDefinition: undefined,
      sourceAssetId: '00000000-0000-0000-0000-000000000009',
      selectedColumns: ['id', 'total'],
      owningGroupId: undefined,
    });

    await tools.get('request_data_product_access')!.run({
      dataProductId: 'dp-2',
      groupId: 'grp-bi',
      reason: 'Quarterly KPI report',
      durationDays: 90,
    });
    expect(requestAccess).toHaveBeenCalledWith('dp-2', {
      groupId: 'grp-bi',
      reason: 'Quarterly KPI report',
      durationDays: 90,
    });

    await tools.get('export_data_product_odps')!.run({ dataProductId: 'dp-2' });
    expect(exportOdps).toHaveBeenCalledWith('dp-2');
  });

  it('returns an MCP error payload when service is unavailable or rejects', async () => {
    const unavailable = register(undefined);
    const res = await unavailable.tools.get('list_data_products')!.run({});
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('unavailable');

    const failing = register({
      get: jest
        .fn()
        .mockRejectedValue(new Error('No Data Product has this id.')),
    });
    const errRes = await failing.tools
      .get('get_data_product')!
      .run({ id: 'missing' });
    expect(errRes.isError).toBe(true);
    expect(errRes.content[0].text).toBe('No Data Product has this id.');
  });
});
