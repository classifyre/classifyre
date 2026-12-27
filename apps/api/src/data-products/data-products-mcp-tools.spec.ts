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
      | 'domainIdsFor'
    >
  >,
  principal: Principal = {
    kind: 'person',
    ref: 'user:1',
  } as unknown as Principal,
  files?: { odps: jest.Mock },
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
    {},
    files,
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
    const odps = jest.fn().mockResolvedValue({ yaml: 'apiVersion: v1.0.0' });

    const { tools, principal } = register(
      {
        list,
        get,
        usesOf,
        previewPort,
        create,
        addOutputPort,
        requestAccess,
        domainIdsFor: jest.fn().mockResolvedValue(['dom-sales']),
      },
      undefined,
      { odps },
    );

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
      sqlDefinition: 'SELECT id FROM erp.public.orders',
      owningGroupId: 'grp-data',
    });
    expect(previewPort).toHaveBeenCalledWith({
      sqlDefinition: 'SELECT id FROM erp.public.orders',
      dataProductId: undefined,
      owningGroupId: 'grp-data',
    });

    await tools.get('create_data_product')!.run({
      name: 'CRM Safe',
      domains: ['Sales'],
      owningGroupId: 'grp-data',
      audienceGroupIds: ['grp-analysts'],
      portName: 'customers',
      sqlDefinition: 'SELECT id FROM crm.public.customers',
    });
    expect(create).toHaveBeenCalledWith(principal, {
      name: 'CRM Safe',
      slug: undefined,
      domainIds: ['dom-sales'],
      description: undefined,
      owningGroupId: 'grp-data',
      buildKind: 'live_sql',
      audience: [{ groupId: 'grp-analysts', role: 'data-reader' }],
      initialPort: {
        portName: 'customers',
        sqlDefinition: 'SELECT id FROM crm.public.customers',
        external: undefined,
      },
    });

    await tools.get('add_data_product_output_port')!.run({
      dataProductId: 'dp-2',
      portName: 'orders',
      sqlDefinition: 'SELECT id, total FROM crm.public.orders',
    });
    expect(addOutputPort).toHaveBeenCalledWith(principal, 'dp-2', {
      portName: 'orders',
      displayName: undefined,
      description: undefined,
      sqlDefinition: 'SELECT id, total FROM crm.public.orders',
      external: undefined,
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
    expect(odps).toHaveBeenCalledWith('dp-2');
  });

  // An agent must not take a suspended certification for an active one.
  it('gives agents the certification state and reason, in the list and one by one', async () => {
    const certification = {
      state: 'suspended',
      reason: 'erp.public.orders fails "fresh daily"',
    };
    const suspended = {
      id: 'dp-1',
      slug: 'eu_sales',
      badge: 'certified',
      certification,
    };
    const { tools } = register({
      list: jest.fn().mockResolvedValue([suspended]),
      get: jest.fn().mockResolvedValue(suspended),
    });
    const listed = JSON.parse(
      (await tools.get('list_data_products')!.run({})).content[0].text,
    );
    expect(listed.dataProducts[0].certification).toEqual(certification);
    const one = JSON.parse(
      (await tools.get('get_data_product')!.run({ id: 'eu_sales' })).content[0]
        .text,
    );
    expect(one.certification).toEqual(certification);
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
