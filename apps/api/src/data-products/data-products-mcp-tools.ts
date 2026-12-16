import { z } from 'zod';
import type { Principal } from '../identity/identity.service';
import type { DataProductsService } from './data-products.service';

export const DATA_PRODUCT_MCP_TOOL_NAMES = [
  'list_data_products',
  'get_data_product',
  'list_data_product_uses',
  'preview_data_product_port',
  'create_data_product',
  'add_data_product_output_port',
  'request_data_product_access',
  'export_data_product_odps',
] as const;

export interface DataProductsMcpServer {
  registerTool(
    name: string,
    config: {
      title?: string;
      description: string;
      inputSchema?: Record<string, z.ZodTypeAny>;
      annotations?: Record<string, unknown>;
    },
    handler: (args: Record<string, unknown>) => Promise<{
      content: Array<{ type: 'text'; text: string }>;
      isError?: boolean;
    }>,
  ): void;
}

const ok = (payload: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
});

const fail = (err: unknown) => ({
  isError: true,
  content: [
    {
      type: 'text' as const,
      text: err instanceof Error ? err.message : String(err),
    },
  ],
});

/**
 * Registers the `data_products` MCP capability group (RFC-DP-001 §8.2).
 * All tools run inside the caller's live IAM principal and workspace context.
 */
export function registerDataProductMcpTools(
  server: DataProductsMcpServer,
  products: DataProductsService | undefined,
  getPrincipal: () => Principal,
): void {
  const requireService = (): DataProductsService => {
    if (!products) {
      throw new Error('Data products service is unavailable.');
    }
    return products;
  };
  server.registerTool(
    'list_data_products',
    {
      title: 'List Data Products',
      description:
        'Browse or search governed Data Products in the workspace storefront by domain, badge (promoted/certified), health status, or search query. Use this first (Search-Before-Create) before proposing a new Data Product.',
      inputSchema: {
        domain: z.string().optional(),
        badge: z.enum(['none', 'promoted', 'certified']).optional(),
        health: z
          .enum(['healthy', 'degraded', 'blocked', 'unavailable', 'retired'])
          .optional(),
        q: z.string().optional(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const items = await requireService().list({
          domain: typeof args.domain === 'string' ? args.domain : undefined,
          badge: typeof args.badge === 'string' ? args.badge : undefined,
          health: typeof args.health === 'string' ? args.health : undefined,
          q: typeof args.q === 'string' ? args.q : undefined,
        });
        return ok({ count: items.length, dataProducts: items });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'get_data_product',
    {
      title: 'Get Data Product',
      description:
        'Read a Data Product specification: business purpose, Input Ports, Output Port schemas (`products.<slug>.<port>`), strict-floor mask badges, health rollup, grants, and Certification Gate status.',
      inputSchema: {
        id: z.string().min(1).describe('Data Product UUID or slug.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return ok(await requireService().get(String(args.id)));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'list_data_product_uses',
    {
      title: 'List Consuming Data Products',
      description:
        'List every Data Product and Output Port that reads a given upstream table (asset) or source, including 30-day read counts and upstream owner block status.',
      inputSchema: {
        scopeType: z.enum(['asset', 'source']),
        scopeId: z.string().uuid(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const uses = await requireService().usesOf(
          args.scopeType,
          args.scopeId,
        );
        return ok({ count: uses.length, uses });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'preview_data_product_port',
    {
      title: 'Preview Data Product Output Port',
      description:
        'Dry-run a live_sql or governed_table Output Port definition to inspect auto-derived Input Ports, owning-group read eligibility, and Strict-Floor column masks without saving.',
      inputSchema: {
        portType: z.enum(['live_sql', 'governed_table']).optional(),
        sqlDefinition: z.string().optional(),
        sourceAssetId: z.string().uuid().optional(),
        selectedColumns: z.array(z.string()).optional(),
        owningGroupId: z.string().optional(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return ok(
          await requireService().previewPort({
            portType: args.portType as
              'live_sql' | 'governed_table' | undefined,
            sqlDefinition:
              typeof args.sqlDefinition === 'string'
                ? args.sqlDefinition
                : undefined,
            sourceAssetId:
              typeof args.sourceAssetId === 'string'
                ? args.sourceAssetId
                : undefined,
            selectedColumns: Array.isArray(args.selectedColumns)
              ? (args.selectedColumns as string[])
              : undefined,
            owningGroupId:
              typeof args.owningGroupId === 'string'
                ? args.owningGroupId
                : undefined,
          }),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'create_data_product',
    {
      title: 'Create Data Product',
      description:
        'Publish a governed Data Product (with an optional initial live_sql or governed_table Output Port exposed under products.<slug>.<port_name>). Enforces owning-group read access and Strict-Floor Mask Inheritance.',
      inputSchema: {
        name: z.string().min(1).max(120),
        slug: z.string().max(63).optional(),
        domain: z.string().min(1).max(63),
        description: z.string().max(4000).optional(),
        owningGroupId: z.string().min(1),
        audienceGroupIds: z.array(z.string()).optional(),
        portName: z.string().max(63).optional(),
        portType: z.enum(['live_sql', 'governed_table']).optional(),
        sqlDefinition: z.string().max(100_000).optional(),
        sourceAssetId: z.string().uuid().optional(),
        selectedColumns: z.array(z.string()).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const hasInitial =
          typeof args.sqlDefinition === 'string' ||
          typeof args.sourceAssetId === 'string';
        const audience = Array.isArray(args.audienceGroupIds)
          ? (args.audienceGroupIds as string[]).map((groupId) => ({
              groupId,
              role: 'data-reader' as const,
            }))
          : undefined;
        const created = await requireService().create(getPrincipal(), {
          name: String(args.name),
          slug: typeof args.slug === 'string' ? args.slug : undefined,
          domain: String(args.domain),
          description:
            typeof args.description === 'string' ? args.description : undefined,
          owningGroupId: String(args.owningGroupId),
          audience,
          ...(hasInitial
            ? {
                initialPort: {
                  portName:
                    typeof args.portName === 'string' ? args.portName : 'main',
                  portType:
                    (args.portType as 'live_sql' | 'governed_table') ??
                    (args.sourceAssetId ? 'governed_table' : 'live_sql'),
                  sqlDefinition:
                    typeof args.sqlDefinition === 'string'
                      ? args.sqlDefinition
                      : undefined,
                  sourceAssetId:
                    typeof args.sourceAssetId === 'string'
                      ? args.sourceAssetId
                      : undefined,
                  selectedColumns: Array.isArray(args.selectedColumns)
                    ? (args.selectedColumns as string[])
                    : undefined,
                },
              }
            : {}),
        });
        return ok(created);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'add_data_product_output_port',
    {
      title: 'Add Output Port to Data Product',
      description:
        'Add a new live_sql or governed_table Output Port (`products.<slug>.<portName>`) to an existing Data Product. Automatically propagates existing Data Product consumer grants to the new port.',
      inputSchema: {
        dataProductId: z.string().min(1),
        portName: z.string().min(1).max(63),
        displayName: z.string().max(120).optional(),
        description: z.string().max(4000).optional(),
        portType: z.enum(['live_sql', 'governed_table']).optional(),
        sqlDefinition: z.string().max(100_000).optional(),
        sourceAssetId: z.string().uuid().optional(),
        selectedColumns: z.array(z.string()).optional(),
        owningGroupId: z.string().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const updated = await requireService().addOutputPort(
          getPrincipal(),
          String(args.dataProductId),
          {
            portName: String(args.portName),
            displayName:
              typeof args.displayName === 'string'
                ? args.displayName
                : undefined,
            description:
              typeof args.description === 'string'
                ? args.description
                : undefined,
            portType:
              (args.portType as 'live_sql' | 'governed_table') ??
              (args.sourceAssetId ? 'governed_table' : 'live_sql'),
            sqlDefinition:
              typeof args.sqlDefinition === 'string'
                ? args.sqlDefinition
                : undefined,
            sourceAssetId:
              typeof args.sourceAssetId === 'string'
                ? args.sourceAssetId
                : undefined,
            selectedColumns: Array.isArray(args.selectedColumns)
              ? (args.selectedColumns as string[])
              : undefined,
            owningGroupId:
              typeof args.owningGroupId === 'string'
                ? args.owningGroupId
                : undefined,
          },
        );
        return ok(updated);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'request_data_product_access',
    {
      title: 'Request Data Product Access',
      description:
        'Submit a governed access request for one of your groups to receive Data reader access on a Data Product.',
      inputSchema: {
        dataProductId: z.string().min(1),
        groupId: z.string().min(1),
        reason: z.string().min(1).max(2000),
        durationDays: z.number().int().min(1).max(365).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return ok(
          await requireService().requestAccess(String(args.dataProductId), {
            groupId: String(args.groupId),
            reason: String(args.reason),
            durationDays:
              typeof args.durationDays === 'number'
                ? args.durationDays
                : undefined,
          }),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'export_data_product_odps',
    {
      title: 'Export Data Product ODPS YAML',
      description:
        'Export the canonical Bitol ODPS v1.0 YAML manifest for a Data Product, linking each Output Port to its Classifyre ODCS contractId.',
      inputSchema: {
        dataProductId: z.string().min(1),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return ok(
          await requireService().exportOdps(String(args.dataProductId)),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
