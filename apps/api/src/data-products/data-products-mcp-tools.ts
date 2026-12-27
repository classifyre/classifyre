import { z } from 'zod';
import type { Principal } from '../identity/identity.service';
import type { QueryCatalogService } from '../data-query/query-catalog.service';
import type { DataProductsService } from './data-products.service';
import type { ProductExportService } from './product-export.service';
import type { InputSuggestionsService } from './input-suggestions.service';

/** An external port: named columns of one scanned table built elsewhere. */
const externalSchema = z
  .object({
    targetAssetId: z.string().uuid(),
    columns: z.array(z.string().min(1).max(255)).min(1).max(500),
    transformationUrl: z.string().max(2000).optional(),
    linkedAssetId: z.string().uuid().optional(),
  })
  .optional()
  .describe(
    'For an external Data Product (buildKind "external") instead of SQL: the scanned table a pipeline outside Classifyre builds, and the columns readers get. Never a whole row.',
  );

const workflowSchema = z
  .object({
    workflowId: z.string().uuid(),
    output: z.string().min(1).max(63),
    publishOnFirstRun: z
      .boolean()
      .optional()
      .describe(
        'Before its first run: publish the port when that run succeeds, with the rights the person has then.',
      ),
  })
  .optional()
  .describe(
    'For a Data Product built by a workflow (buildKind "workflow") instead of SQL: the workflow and the output this port shares. It gets every column that may be shared. Before the first run the port waits for it. A product may take tables of several workflows, one port each; a workflow that builds another product already is refused.',
  );

const workflowOf = (
  value: unknown,
):
  | { workflowId: string; output: string; publishOnFirstRun?: boolean }
  | undefined =>
  value && typeof value === 'object'
    ? (value as {
        workflowId: string;
        output: string;
        publishOnFirstRun?: boolean;
      })
    : undefined;

const externalOf = (
  value: unknown,
):
  | {
      targetAssetId: string;
      columns: string[];
      transformationUrl?: string;
      linkedAssetId?: string;
    }
  | undefined =>
  value && typeof value === 'object'
    ? (value as {
        targetAssetId: string;
        columns: string[];
        transformationUrl?: string;
        linkedAssetId?: string;
      })
    : undefined;

export const DATA_PRODUCT_MCP_TOOL_NAMES = [
  'list_data_products',
  'get_data_product',
  'get_data_product_options',
  'list_data_product_uses',
  'suggest_data_product_inputs',
  'preview_data_product_port',
  'create_data_product',
  'update_data_product',
  'add_data_product_output_port',
  'request_data_product_access',
  'export_data_product_odps',
  'list_data_product_consent_requests',
  'decide_data_product_consent',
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

/** What finding tables for a product needs besides the products themselves. */
export interface DataProductInputSearch {
  suggestions?: Pick<InputSuggestionsService, 'suggest'>;
  catalog?: Pick<QueryCatalogService, 'publicCatalog'>;
}

/** Enough to choose from without filling the caller's context. */
const SUGGESTED_TABLES = 8;

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.map(String) : undefined;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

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
  inputs: DataProductInputSearch = {},
  files?: Pick<ProductExportService, 'odps'>,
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
        'Browse or search governed Data Products in the workspace storefront by domain, badge (promoted/certified), health status, or search query. Use this first (Search-Before-Create) before proposing a new Data Product. A product with `sunset` set is deprecated: it retires on `sunset.at`, so prefer `sunset.replacement`. `certification.state` other than "active" means the Certified badge does not hold right now.',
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
        'Read a Data Product specification: business purpose, Input Ports, Output Port schemas (`products.<slug>.<port>`), inherited masks, what each input owner approved, health and its `causes`, grants, certification checks and `certification` (state and reason), `sunset` (end date and replacement while deprecated), and `context`: the instructions, constraints and verified sample queries to follow when you query it. `metricCount` says how many metrics it has: if a metric fits the question, use query_metrics (list_metrics names them) instead of writing SQL.',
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
    'get_data_product_options',
    {
      title: 'What You May Build With',
      description:
        'Before creating a Data Product: the teams you may publish for (owningGroupId), the domains there are, whether you may start a new domain, and the products you may add a port to. canPublish false means you can only propose a product, without a team.',
      annotations: READ_ONLY,
    },
    async () => {
      try {
        return ok(await requireService().options());
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'suggest_data_product_inputs',
    {
      title: 'Find Tables By Meaning',
      description:
        'Find the tables and Data Products that fit what someone wants to build or ask, in their own words: by meaning, by words, by the links and key columns they share. Only tables you may see; each with its SQL name, its columns (masked ones marked), its glossary terms, why it fits, and how the tables found are linked. Use it before writing SQL.',
      inputSchema: {
        description: z
          .string()
          .min(1)
          .max(2000)
          .describe(
            'What the data should answer, e.g. "revenue per customer and month".',
          ),
        pickedAssetIds: z
          .array(z.string())
          .max(50)
          .optional()
          .describe('Tables already chosen: finds what goes with them.'),
        productId: z.string().uuid().optional(),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        if (!inputs.suggestions || !inputs.catalog) {
          throw new Error('Finding tables is unavailable.');
        }
        const [{ suggestions }, catalog] = await Promise.all([
          inputs.suggestions.suggest({
            description: String(args.description),
            pickedAssetIds: strings(args.pickedAssetIds) ?? [],
            productId: text(args.productId),
          }),
          inputs.catalog.publicCatalog(),
        ]);
        const tables = new Map(
          catalog.sources.flatMap((source) =>
            source.tables.map((table) => [table.assetId, table] as const),
          ),
        );
        const found = suggestions.slice(0, SUGGESTED_TABLES);
        const picked = new Set([
          ...found.map((suggestion) => suggestion.assetId),
          ...(strings(args.pickedAssetIds) ?? []),
        ]);
        return ok({
          tables: found.map((suggestion) => {
            const table = tables.get(suggestion.assetId);
            return {
              sqlName: suggestion.sqlName,
              assetId: suggestion.assetId,
              why: suggestion.reasons.map((reason) =>
                [reason.kind, reason.via, reason.terms?.join(', ')]
                  .filter(Boolean)
                  .join(': '),
              ),
              ...(table?.terms?.length
                ? { terms: table.terms.map((term) => term.term) }
                : {}),
              ...(table && !table.canQuery
                ? { canQuery: false, reason: table.reason }
                : {}),
              columns: (table?.columns ?? []).map((column) =>
                [
                  column.name,
                  column.type,
                  column.access && !column.inClear
                    ? `[${column.access}${column.mask ? ` ${column.mask}` : ''}]`
                    : '',
                  column.term ? `= ${column.term.term}` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
              ),
            };
          }),
          links: (catalog.relations ?? [])
            .filter(
              (link) =>
                link.fromColumn &&
                link.toColumn &&
                picked.has(link.fromAssetId) &&
                picked.has(link.toAssetId),
            )
            .map(
              (link) =>
                `${tables.get(link.fromAssetId)?.sqlName}.${link.fromColumn} = ${tables.get(link.toAssetId)?.sqlName}.${link.toColumn}`,
            ),
          more: Math.max(0, suggestions.length - found.length),
        });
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
        'Dry-run an Output Port without saving (its SQL, or for an external Data Product the table and columns): the Input Ports it reads, whether their owners have to approve first (and why not, when not), whether the owning group can read them, and the masks its columns inherit.',
      inputSchema: {
        sqlDefinition: z.string().optional(),
        external: externalSchema,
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
            external: externalOf(args.external),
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
        glossaryTerms: z
          .array(z.string().min(1).max(200))
          .max(20)
          .optional()
          .describe(
            'What it is about: names or keys of terms the glossary has (lookup_glossary).',
          ),
        owningGroupId: z
          .string()
          .min(1)
          .optional()
          .describe('A team from get_data_product_options.'),
        audienceGroupIds: z.array(z.string()).optional(),
        buildKind: z
          .enum(['live_sql', 'workflow', 'external'])
          .optional()
          .describe(
            '"live_sql" (default): Classifyre runs SQL on every read. "workflow": each port shares a table that a workflow in Classifyre builds. "external": each port shares named columns of one scanned table a pipeline outside Classifyre (dbt, Databricks, Spark…) builds. Cannot change later.',
          ),
        portName: z.string().max(63).optional(),
        sqlDefinition: z.string().max(100_000).optional(),
        external: externalSchema,
        workflow: workflowSchema,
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
          Boolean(args.external) ||
          Boolean(args.workflow);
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
          ...(args.glossaryTerms !== undefined
            ? {
                glossaryTermIds: await requireService().termIdsFor(
                  strings(args.glossaryTerms) ?? [],
                ),
              }
            : {}),
          owningGroupId:
            typeof args.owningGroupId === 'string'
              ? args.owningGroupId
              : undefined,
          buildKind:
            args.buildKind === 'external' || args.buildKind === 'workflow'
              ? args.buildKind
              : 'live_sql',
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
                  external: externalOf(args.external),
                  workflow: workflowOf(args.workflow),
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
    'update_data_product',
    {
      title: 'Update Data Product',
      description:
        'Change what a Data Product says about itself: name, domains, glossary terms, description, who it is for and how to use it. Only what you give changes. What its ports serve does not change here.',
      inputSchema: {
        id: z.string().min(1).describe('Data Product UUID or slug.'),
        name: z.string().min(1).max(120).optional(),
        description: z.string().max(4000).optional(),
        domains: z
          .array(z.string().min(1).max(120))
          .min(1)
          .max(10)
          .optional()
          .describe('All its domains by name, the main one first.'),
        glossaryTerms: z
          .array(z.string().min(1).max(200))
          .max(20)
          .optional()
          .describe('All its glossary terms, by name or key.'),
        intendedAudience: z.string().max(1000).optional(),
        instructions: z
          .string()
          .max(4000)
          .optional()
          .describe('How to use it, read by people and by AI that query it.'),
        constraints: z.array(z.string().max(500)).max(50).optional(),
        tags: z.array(z.string().max(80)).max(50).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const service = requireService();
        const current = await service.get(String(args.id));
        const domains = strings(args.domains);
        const terms = strings(args.glossaryTerms);
        return ok(
          await service.update(current.id, {
            ...(args.name !== undefined ? { name: text(args.name) } : {}),
            ...(args.description !== undefined
              ? { description: text(args.description) }
              : {}),
            ...(domains
              ? { domainIds: await service.domainIdsFor(domains) }
              : {}),
            ...(terms
              ? { glossaryTermIds: await service.termIdsFor(terms) }
              : {}),
            ...(args.intendedAudience !== undefined
              ? { intendedAudience: text(args.intendedAudience) }
              : {}),
            ...(args.instructions !== undefined ||
            args.constraints !== undefined
              ? {
                  context: {
                    ...current.context,
                    ...(args.instructions !== undefined
                      ? { instructions: text(args.instructions) }
                      : {}),
                    ...(args.constraints !== undefined
                      ? { constraints: strings(args.constraints) }
                      : {}),
                  },
                }
              : {}),
            ...(args.tags !== undefined ? { tags: strings(args.tags) } : {}),
          }),
        );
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
        external: externalSchema,
        workflow: workflowSchema,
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
            external: externalOf(args.external),
            workflow: workflowOf(args.workflow),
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
        if (!files) throw new Error('Data products service is unavailable.');
        return ok(await files.odps(String(args.dataProductId)));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'list_data_product_consent_requests',
    {
      title: 'List Data Product Consent Requests',
      description:
        'The requests waiting for you, as an owner or steward of a table, to let a Data Product use it. Each shows the product and its purpose, its owner, the groups that read it, the columns of your table it returns with their masks, and the rows its team reads. A request may be about a change to an approval you gave already (new columns or a new owning team); the approval keeps serving the live version meanwhile.',
      inputSchema: {},
      annotations: READ_ONLY,
    },
    async () => {
      try {
        const { consents } = await requireService().pendingDecisions();
        return ok({ count: consents.length, requests: consents });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'decide_data_product_consent',
    {
      title: 'Decide a Data Product Consent Request',
      description:
        'Approve or reject one Data Product using one of your tables. A rejection needs a reason the team can act on. An approval may end on a date (expiresAt, at most two years ahead); without one it holds until withdrawn. Approving lets only that product read the table, masked as for an ordinary data reader; nobody gets the table itself.',
      inputSchema: {
        dataProductId: z.string().min(1),
        assetId: z.string().min(1),
        decision: z.enum(['approve', 'reject']),
        note: z.string().max(2000).optional(),
        expiresAt: z
          .string()
          .datetime()
          .optional()
          .describe('ISO date-time the approval ends; only for approve.'),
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
          await requireService().decideConsent(
            String(args.dataProductId),
            String(args.assetId),
            {
              decision: args.decision === 'reject' ? 'reject' : 'approve',
              note: text(args.note),
              expiresAt: text(args.expiresAt),
            },
          ),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
