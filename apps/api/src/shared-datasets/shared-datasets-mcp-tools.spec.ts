import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';
import type { Principal } from '../identity/identity.service';
import {
  SHARED_DATASET_MCP_TOOL_NAMES,
  registerSharedDatasetMcpTools,
} from './shared-datasets-mcp-tools';
import type { SharedDatasetsService } from './shared-datasets.service';

type RegisteredTool = {
  schema: z.ZodTypeAny;
  readOnly: boolean;
  run: (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    isError?: boolean;
  }>;
};

function register(
  service?: Partial<
    Pick<
      SharedDatasetsService,
      'list' | 'get' | 'usesOf' | 'describe' | 'create' | 'audienceOf'
    >
  >,
  principal?: Principal,
) {
  const tools = new Map<string, RegisteredTool>();
  const requirePerson = jest.fn();
  const jsonResult = jest.fn((payload: unknown) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
  }));

  registerSharedDatasetMcpTools(
    {
      registerTool: (name, config, cb) => {
        tools.set(name, {
          schema: config.inputSchema as z.ZodTypeAny,
          readOnly: config.annotations?.readOnlyHint === true,
          run: cb,
        });
      },
    },
    service as SharedDatasetsService | undefined,
    { requirePerson, jsonResult, getPrincipal: () => principal },
  );

  return { tools, requirePerson, jsonResult };
}

describe('shared-datasets MCP tools', () => {
  it('registers exactly SHARED_DATASET_MCP_TOOL_NAMES', () => {
    const { tools } = register({});
    expect([...tools.keys()].sort()).toEqual(
      [...SHARED_DATASET_MCP_TOOL_NAMES].sort(),
    );
  });

  it('rejects unknown keys via z.strictObject', () => {
    const { tools } = register({});
    expect(
      tools.get('list_shared_datasets')!.schema.safeParse({ extra: 1 }).success,
    ).toBe(false);
    expect(
      tools.get('get_shared_dataset')!.schema.safeParse({
        assetId: '00000000-0000-0000-0000-000000000001',
        bogus: true,
      }).success,
    ).toBe(false);
    expect(
      tools.get('list_shared_dataset_uses')!.schema.safeParse({
        scopeType: 'asset',
        scopeId: '00000000-0000-0000-0000-000000000001',
        extra: 'no',
      }).success,
    ).toBe(false);
  });

  it('delegates reads and create to SharedDatasetsService', async () => {
    const list = jest.fn().mockResolvedValue([{ assetId: 'ds-1' }]);
    const get = jest.fn().mockResolvedValue({ assetId: 'ds-1', sql: 'SELECT 1' });
    const usesOf = jest.fn().mockResolvedValue([{ datasetId: 'ds-1' }]);
    const describe = jest.fn().mockResolvedValue({ canShare: true, columns: [] });
    const create = jest.fn().mockResolvedValue({ assetId: 'ds-2' });
    const principal = { kind: 'person', ref: 'user:1' } as unknown as Principal;

    const { tools, requirePerson, jsonResult } = register(
      { list, get, usesOf, describe, create },
      principal,
    );

    await tools.get('list_shared_datasets')!.run({});
    expect(list).toHaveBeenCalledTimes(1);

    await tools.get('get_shared_dataset')!.run({
      assetId: '00000000-0000-0000-0000-000000000001',
    });
    expect(get).toHaveBeenCalledWith('00000000-0000-0000-0000-000000000001');

    await tools.get('list_shared_dataset_uses')!.run({
      scopeType: 'asset',
      scopeId: '00000000-0000-0000-0000-000000000002',
    });
    expect(usesOf).toHaveBeenCalledWith(
      'asset',
      '00000000-0000-0000-0000-000000000002',
    );

    await tools.get('describe_shared_dataset')!.run({
      sql: 'SELECT id FROM shop.public.customers',
      owningGroupId: 'grp-data',
    });
    expect(describe).toHaveBeenCalledWith({
      sql: 'SELECT id FROM shop.public.customers',
      owningGroupId: 'grp-data',
    });

    await tools.get('create_shared_dataset')!.run({
      name: 'customers_safe',
      domain: 'sales',
      sql: 'SELECT id FROM shop.public.customers',
      owningGroupId: 'grp-data',
      audience: [{ groupId: 'grp-analysts', roleKey: 'data-reader' }],
    });
    expect(create).toHaveBeenCalledWith(principal, {
      name: 'customers_safe',
      domain: 'sales',
      description: undefined,
      sql: 'SELECT id FROM shop.public.customers',
      owningGroupId: 'grp-data',
      audience: [{ groupId: 'grp-analysts', roleKey: 'data-reader' }],
    });

    expect(requirePerson).toHaveBeenCalledTimes(5);
    expect(jsonResult).toHaveBeenCalledTimes(5);
  });

  it('requires a principal for create_shared_dataset and throws NotFound when unavailable', async () => {
    const { tools } = register({}, undefined);
    await expect(
      tools.get('create_shared_dataset')!.run({
        name: 'ds',
        domain: 'sales',
        sql: 'SELECT 1',
        owningGroupId: 'grp-1',
      }),
    ).rejects.toThrow(ForbiddenException);

    const unavailable = register(undefined);
    await expect(
      unavailable.tools.get('list_shared_datasets')!.run({}),
    ).rejects.toThrow(NotFoundException);
  });
});
