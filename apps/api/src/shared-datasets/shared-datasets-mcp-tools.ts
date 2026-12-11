import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { z } from 'zod';
import { CLS_PRINCIPAL } from '../identity/iam-access-policy';
import type { Principal } from '../identity/identity.service';
import type { SharedDatasetsService } from './shared-datasets.service';

export const SHARED_DATASET_MCP_TOOL_NAMES = [
  'list_shared_datasets',
  'get_shared_dataset',
  'list_shared_dataset_uses',
  'describe_shared_dataset',
  'create_shared_dataset',
] as const;

export interface SharedDatasetsMcpServer {
  registerTool(
    name: string,
    config: {
      title?: string;
      description?: string;
      inputSchema?: z.ZodTypeAny | Record<string, z.ZodTypeAny>;
      annotations?: {
        readOnlyHint?: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
      };
    },
    cb: (args: Record<string, unknown>) => Promise<{
      content: Array<{ type: 'text'; text: string }>;
      isError?: boolean;
    }>,
  ): unknown;
}

export interface SharedDatasetsMcpHelpers {
  requirePerson: () => void;
  jsonResult: (payload: unknown) => {
    content: Array<{ type: 'text'; text: string }>;
  };
  getPrincipal?: () => Principal | undefined;
}

function defaultGetPrincipal(): Principal | undefined {
  const cls = ClsServiceManager.getClsService();
  return cls.isActive()
    ? cls.get<Principal | undefined>(CLS_PRINCIPAL)
    : undefined;
}

export function registerSharedDatasetMcpTools(
  server: SharedDatasetsMcpServer,
  sharedDatasets: SharedDatasetsService | undefined,
  helpers: SharedDatasetsMcpHelpers,
): void {
  const requireService = (): SharedDatasetsService => {
    if (!sharedDatasets) {
      throw new NotFoundException('Shared datasets are unavailable.');
    }
    return sharedDatasets;
  };

  server.registerTool(
    'list_shared_datasets',
    {
      title: 'List shared datasets',
      description:
        'List every governed shared dataset in the workspace (name, domain, sqlName, description, promoted/certified status, owning group, input tables, and block state). Use this first before creating a new dataset to avoid duplicates.',
      inputSchema: z.strictObject({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      helpers.requirePerson();
      return helpers.jsonResult(await requireService().list());
    },
  );

  server.registerTool(
    'get_shared_dataset',
    {
      title: 'Get shared dataset',
      description:
        'Read one shared dataset by its assetId, including its live SQL definition, output columns with strict-floor inherited classifications, input tables, audience groups, and blocks.',
      inputSchema: z.strictObject({
        assetId: z.string().uuid(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      helpers.requirePerson();
      const assetId = String(args.assetId);
      const service = requireService();
      const dataset = await service.get(assetId);
      const principal = (helpers.getPrincipal ?? defaultGetPrincipal)();
      const audience =
        principal && typeof service.audienceOf === 'function'
          ? await service.audienceOf(principal, assetId).catch(() => [])
          : [];
      return helpers.jsonResult({ ...dataset, audience });
    },
  );

  server.registerTool(
    'list_shared_dataset_uses',
    {
      title: 'List shared datasets using a table or source',
      description:
        'List every shared dataset that reads a specific table asset or any table of a source, including owner, 30-day read count, and block status. Use this during quality or source-failure triage to identify degraded downstream shared datasets.',
      inputSchema: z.strictObject({
        scopeType: z.enum(['asset', 'source']),
        scopeId: z.string().uuid(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      helpers.requirePerson();
      return helpers.jsonResult(
        await requireService().usesOf(
          String(args.scopeType),
          String(args.scopeId),
        ),
      );
    },
  );

  server.registerTool(
    'describe_shared_dataset',
    {
      title: 'Describe SQL as a shared dataset',
      description:
        'Preview a SQL query as a shared dataset: output columns, strict-floor inherited classifications/masks, input tables, and whether the caller and owning group may publish it.',
      inputSchema: z.strictObject({
        sql: z.string().trim().min(1).max(32_000),
        owningGroupId: z.string().min(1).optional(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      helpers.requirePerson();
      return helpers.jsonResult(
        await requireService().describe({
          sql: String(args.sql),
          ...(typeof args.owningGroupId === 'string'
            ? { owningGroupId: args.owningGroupId }
            : {}),
        }),
      );
    },
  );

  server.registerTool(
    'create_shared_dataset',
    {
      title: 'Create shared dataset',
      description:
        'Publish a live zero-copy SQL query as a governed shared dataset. Always inherits strict-floor column classifications, masks, and row filters from its input tables and notifies underlying table owners.',
      inputSchema: z.strictObject({
        name: z.string().trim().min(1).max(64),
        domain: z.string().trim().min(1).max(64),
        description: z.string().max(4000).optional(),
        sql: z.string().trim().min(1).max(32_000),
        owningGroupId: z.string().min(1),
        audience: z
          .array(
            z.strictObject({
              groupId: z.string().min(1),
              roleKey: z
                .enum(['data-reader', 'data-reader-unmasked'])
                .optional(),
            }),
          )
          .optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      helpers.requirePerson();
      const principal = (helpers.getPrincipal ?? defaultGetPrincipal)();
      if (!principal) {
        throw new ForbiddenException(
          'Creating shared datasets requires a signed-in person principal.',
        );
      }
      return helpers.jsonResult(
        await requireService().create(principal, {
          name: String(args.name),
          domain: String(args.domain),
          description:
            typeof args.description === 'string' ? args.description : undefined,
          sql: String(args.sql),
          owningGroupId: String(args.owningGroupId),
          audience: Array.isArray(args.audience) ? args.audience : undefined,
        }),
      );
    },
  );
}
