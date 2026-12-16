import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Severity } from '@prisma/client';
import { DataRequestSpecSchema } from '@workspace/schemas/data-request';
import type { DataRequestsService } from './data-requests.service';

export const DATA_REQUEST_MCP_TOOL_NAMES = [
  'list_data_requests',
  'get_data_request',
  'check_data_request',
  'describe_data_request',
  'create_data_request',
  'submit_data_request',
  'add_data_request_comment',
  'deliver_data_request',
] as const;

export interface DataRequestsMcpServer {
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

export interface DataRequestsMcpHelpers {
  requirePerson: () => void;
  jsonResult: (payload: unknown) => {
    content: Array<{ type: 'text'; text: string }>;
  };
}

export function registerDataRequestMcpTools(
  server: DataRequestsMcpServer,
  dataRequests: DataRequestsService | undefined,
  helpers: DataRequestsMcpHelpers,
): void {
  const requireService = (): DataRequestsService => {
    if (!dataRequests) {
      throw new NotFoundException('Data requests are unavailable.');
    }
    return dataRequests;
  };
  server.registerTool(
    'list_data_requests',
    {
      title: 'List data requests',
      description:
        'List dataset requests in the current workspace. Use scope "mine" for requests you created, "team" for requests routed to your data-team groups, or "all" (requires case.view).',
      inputSchema: z.strictObject({
        scope: z.enum(['mine', 'team', 'all']).optional(),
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
      const scope =
        (args.scope as 'mine' | 'team' | 'all' | undefined) ?? 'mine';
      const result = await requireService().list(scope);
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'get_data_request',
    {
      title: 'Get data request',
      description:
        'Read one data request by its case id, including its visual join spec, generated or hand-edited SQL, delivery history, and live dataset status.',
      inputSchema: z.strictObject({
        id: z.string().min(1),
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
      const result = await requireService().get(String(args.id));
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'check_data_request',
    {
      title: 'Check data request SQL',
      description:
        'Run a fast static check of a data request SQL query against the routed group catalog, reporting whether each table exists, whether the routed group can query it, and which columns are masked or hidden.',
      inputSchema: z.strictObject({
        id: z.string().min(1),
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
      const result = await requireService().check(String(args.id));
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'describe_data_request',
    {
      title: 'Describe data request lineage and mask floors',
      description:
        'Describe a data request SQL query as the routed group: output columns, strict-floor inherited classifications/masks, upstream tables, and any publishing problems.',
      inputSchema: z.strictObject({
        id: z.string().min(1),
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
      const result = await requireService().describe(String(args.id));
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'create_data_request',
    {
      title: 'Create data request',
      description:
        'Create a new draft data request asking a data-team group for a governed Data Product (or a new Output Port on an existing Data Product). Provide a title, routeGroupId (group with data_product.publish), audienceGroupId (group that should read the product), and optionally a canvas spec (tables, joins, filters).',
      inputSchema: z.strictObject({
        title: z.string().trim().min(1).max(200),
        description: z.string().max(4000).optional(),
        priority: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
        routeGroupId: z.string().min(1),
        audienceGroupId: z.string().min(1),
        spec: DataRequestSpecSchema.optional(),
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
      const result = await requireService().create({
        title: String(args.title),
        description:
          typeof args.description === 'string' ? args.description : undefined,
        priority: args.priority as Severity | undefined,
        routeGroupId: String(args.routeGroupId),
        audienceGroupId: String(args.audienceGroupId),
        spec: args.spec as Record<string, unknown> | undefined,
      });
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'submit_data_request',
    {
      title: 'Submit data request',
      description:
        'Submit a draft data request to its routed data-team group so the team is notified and can claim and deliver a Data Product.',
      inputSchema: z.strictObject({
        id: z.string().min(1),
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
      const result = await requireService().submit(String(args.id));
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'add_data_request_comment',
    {
      title: 'Comment on data request',
      description:
        'Post a comment onto a data request (for example, recommending an existing Certified Data Product to reuse instead of creating a duplicate, or sharing a minimization checklist).',
      inputSchema: z.strictObject({
        id: z.string().min(1),
        body: z.string().trim().min(1).max(4000),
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
      const result = await requireService().addComment(String(args.id), {
        body: String(args.body),
      });
      return helpers.jsonResult(result);
    },
  );

  server.registerTool(
    'deliver_data_request',
    {
      title: 'Deliver Data Product for data request',
      description:
        'Fulfil a submitted data request by delivering a Data Product Output Port (newly published, newly added to an existing Data Product, or linked from a Certified Data Product). The Data Product must already be granted to the request audience group.',
      inputSchema: z.strictObject({
        id: z.string().min(1),
        dataProductId: z.string().uuid(),
        outputPortId: z.string().uuid(),
        note: z.string().max(2000).optional(),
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
      const result = await requireService().deliver(String(args.id), {
        dataProductId: String(args.dataProductId),
        outputPortId: String(args.outputPortId),
        ...(typeof args.note === 'string' ? { note: args.note } : {}),
      });
      return helpers.jsonResult(result);
    },
  );
}
