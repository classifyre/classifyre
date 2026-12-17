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
        domain: z
          .string()
          .optional()
          .describe(
            'Key or id of a domain (a glossary term of the "domains" scheme).',
          ),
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
        'Read a Data Product specification: business purpose, Input Ports, Output Port schemas (`products.<slug>.<port>`), inherited masks, what each input owner approved, health, grants, certification checks, and `context`: the instructions, constraints and verified sample queries to follow when you query it.',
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
        'Dry-run the SQL of an Output Port without saving: the Input Ports it reads, whether their owners have to approve first (and why not, when not), whether the owning group can read them, and the masks its columns inherit.',
      inputSchema: {
        sqlDefinition: z.string(),
        dataProductId: z.string().uuid().optional(),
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
            sqlDefinition:
              typeof args.sqlDefinition === 'string'
                ? args.sqlDefinition
                : undefined,
            dataProductId:
              typeof args.dataProductId === 'string'
                ? args.dataProductId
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
        'Create a governed Data Product, with an optional first Output Port exposed under products.<slug>.<port_name>. Leave out owningGroupId to propose it: any publishing team can then claim and build it. With SQL the port goes live at once, unless the owner of a governed input has to approve first: then it stays a draft and the owner is asked.',
      inputSchema: {
        name: z.string().min(1).max(120),
        slug: z.string().max(63).optional(),
        domains: z
          .array(z.string().min(1).max(120))
          .min(1)
          .max(10)
          .describe(
            'Names of the business domains it belongs to, the main one first. Reuse the existing ones: list_glossary_terms with scheme "domains". A name the glossary does not know starts a new domain.',
          ),
        description: z.string().max(4000).optional(),
        owningGroupId: z.string().min(1).optional(),
        audienceGroupIds: z.array(z.string()).optional(),
        portName: z.string().max(63).optional(),
        sqlDefinition: z.string().max(100_000).optional(),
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
        const hasInitial = typeof args.sqlDefinition === 'string';
        const audience = Array.isArray(args.audienceGroupIds)
          ? (args.audienceGroupIds as string[]).map((groupId) => ({
              groupId,
              role: 'data-reader' as const,
            }))
          : undefined;
        const created = await requireService().create(getPrincipal(), {
          name: String(args.name),
          slug: typeof args.slug === 'string' ? args.slug : undefined,
          domainIds: await requireService().domainIdsFor(
            (args.domains as string[]).map(String),
          ),
          description:
            typeof args.description === 'string' ? args.description : undefined,
          owningGroupId:
            typeof args.owningGroupId === 'string'
              ? args.owningGroupId
              : undefined,
          audience,
          ...(hasInitial
            ? {
                initialPort: {
                  portName:
                    typeof args.portName === 'string' ? args.portName : 'main',
                  sqlDefinition:
                    typeof args.sqlDefinition === 'string'
                      ? args.sqlDefinition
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
        'Add an Output Port (`products.<slug>.<portName>`) to an existing Data Product. With SQL it goes live and gets the existing consumer grants, unless an input owner has to approve first: then it stays a draft and the owner is asked.',
      inputSchema: {
        dataProductId: z.string().min(1),
        portName: z.string().min(1).max(63),
        displayName: z.string().max(120).optional(),
        description: z.string().max(4000).optional(),
        sqlDefinition: z.string().max(100_000).optional(),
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
            sqlDefinition:
              typeof args.sqlDefinition === 'string'
                ? args.sqlDefinition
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
        'Export the canonical Bitol ODPS v1.1.0 YAML document of a Data Product, linking each Output Port to its ODCS contract.',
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
