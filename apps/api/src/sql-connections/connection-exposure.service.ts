import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ActorContextService } from '../identity/actor-context.service';
import { AuditTrailService } from '../identity/audit-trail.service';
import {
  DATA_RESOURCE,
  assetResource,
  sourceResource,
} from '../identity/audit-resources';
import { GovernanceService } from '../governance/governance.service';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import {
  isOpenToConnections,
  type ScopeIds,
} from '../data-query/connection-scope';
import { ConnectionRightsService } from './connection-rights.service';
import { splitExposures, splitScoped } from './connection-scope-rules';
import type {
  DataConnectionExposureDto,
  DataConnectionExposureItemDto,
  DataConnectionReachableSourceDto,
  DataConnectionScopeItemDto,
} from './data-connection.dto';

/**
 * Lifecycles in which a Data Product no longer holds its Input Ports open to
 * SQL connections: deprecating (or retiring) it comes before closing them.
 */
const WINDING_DOWN = new Set(['deprecated', 'retired']);

/**
 * What SQL connections may reach at all (docs/prd/DQ §5.7, opt-in): sources
 * and tables opened by whoever governs them, what a person may put in a
 * connection, and the names connections and audit rows show.
 */
@Injectable()
export class ConnectionExposureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actors: ActorContextService,
    private readonly audit: AuditTrailService,
    private readonly governance: GovernanceService,
    private readonly catalog: QueryCatalogService,
    private readonly rights: ConnectionRightsService,
  ) {}

  /** Every opened source/table and explicitly closed table override. */
  async open(): Promise<{
    openSourceIds: string[];
    openAssetIds: string[];
    closedAssetIds: string[];
  }> {
    return splitExposures(await this.prisma.dataConnectionExposure.findMany());
  }

  /** Is a table or source open to connections, and by whom (itself or its source)? */
  async exposureOf(
    type: 'asset' | 'source',
    id: string,
    sourceId: string,
  ): Promise<DataConnectionExposureDto> {
    const rows = await this.prisma.dataConnectionExposure.findMany({
      where: {
        OR: [
          ...(type === 'asset'
            ? [{ scopeType: 'ASSET' as const, scopeId: id }]
            : []),
          { scopeType: 'SOURCE' as const, scopeId: sourceId },
        ],
      },
    });
    const own = rows.find(
      (r) =>
        r.scopeType === (type === 'asset' ? 'ASSET' : 'SOURCE') &&
        r.scopeId === id,
    );
    const viaSource =
      type === 'asset'
        ? rows.find((r) => r.scopeType === 'SOURCE' && r.scopeId === sourceId)
        : undefined;
    const sourceOpen =
      type === 'source'
        ? Boolean(own && own.open !== false)
        : Boolean(viaSource && viaSource.open !== false);
    if (type === 'source') {
      const overrideRows = await this.prisma.dataConnectionExposure.findMany({
        where: { scopeType: 'ASSET' },
      });
      const assets = overrideRows.length
        ? await this.prisma.asset.findMany({
            where: {
              id: { in: overrideRows.map((r) => r.scopeId) },
              sourceId: id,
            },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : [];
      const ruleOf = new Map(
        overrideRows.map((r) => [r.scopeId, r.open !== false]),
      );
      const overrides = assets
        .filter((a) => ruleOf.get(a.id) !== sourceOpen)
        .map((a) => ({
          id: a.id,
          name: a.name,
          open: ruleOf.get(a.id) === true,
        }));
      return {
        overrides,
        open: sourceOpen,
        inheritedFromSource: false,
        overridden: false,
        sourceOpen,
        openedBy: sourceOpen ? (own?.openedBy ?? null) : null,
        openedAt: sourceOpen ? (own?.openedAt ?? null) : null,
      };
    }
    if (own) {
      const ownOpen = own.open !== false;
      return {
        open: ownOpen,
        inheritedFromSource: false,
        overridden: true,
        sourceOpen,
        openedBy: own.openedBy ?? null,
        openedAt: own.openedAt ?? null,
      };
    }
    return {
      open: sourceOpen,
      inheritedFromSource: sourceOpen,
      overridden: false,
      sourceOpen,
      openedBy: sourceOpen ? (viaSource?.openedBy ?? null) : null,
      openedAt: sourceOpen ? (viaSource?.openedAt ?? null) : null,
    };
  }

  /**
   * Opens or closes a table or source to SQL connections. Who governs it
   * decides: `asset.govern`, its owner or steward, or a manager.
   *
   * Opening or closing a source applies to all its existing and future tables
   * unless a table has its own explicit override (`open = true` or `open = false`).
   * A table can override its source's setting, or pass `inherit: true` to clear
   * its override and follow its source again.
   *
   * A table a draft or active shared dataset open to connections reads stays
   * open until that dataset is deprecated, retired or closed itself; a dataset
   * opens only once its tables are open (DQ §5.12).
   */
  async setExposure(
    type: 'asset' | 'source',
    id: string,
    open: boolean,
    options?: { inherit?: boolean },
  ): Promise<DataConnectionExposureDto> {
    const scopeType = type === 'asset' ? 'ASSET' : 'SOURCE';
    const governed = await this.governance.mayGovernScope({
      scopeType,
      scopeId: id,
    });
    if (!governed.allowed && !(await this.rights.canManage())) {
      this.rights.refuse('asset.govern');
    }
    const before = await this.exposureOf(type, id, governed.sourceId);
    const inherit = type === 'asset' && Boolean(options?.inherit);
    const targetOpen = inherit ? before.sourceOpen : open;

    if (targetOpen && !before.open && type === 'asset') {
      await this.assertDatasetInputsOpen(id);
    }
    if (!targetOpen && before.open) {
      await this.assertNoLiveDatasetReads(type, id);
    }

    const actorRef = this.actors.current().ref ?? null;
    if (type === 'source') {
      if (targetOpen) {
        await this.prisma.dataConnectionExposure.upsert({
          where: { scopeType_scopeId: { scopeType, scopeId: id } },
          create: {
            scopeType,
            scopeId: id,
            open: true,
            openedBy: actorRef,
          },
          update: {
            open: true,
            openedBy: actorRef,
            openedAt: new Date(),
          },
        });
      } else {
        await this.prisma.dataConnectionExposure.deleteMany({
          where: { scopeType, scopeId: id },
        });
      }
    } else if (inherit) {
      await this.prisma.dataConnectionExposure.deleteMany({
        where: { scopeType, scopeId: id },
      });
    } else if (targetOpen === before.sourceOpen) {
      // Setting an asset to match its source clears an opposite override,
      // while leaving an already-matching explicit pin intact.
      if (before.overridden && before.open !== targetOpen) {
        await this.prisma.dataConnectionExposure.deleteMany({
          where: { scopeType, scopeId: id },
        });
      }
    } else {
      // Asset state differs from its source: record an explicit per-asset override.
      await this.prisma.dataConnectionExposure.upsert({
        where: { scopeType_scopeId: { scopeType, scopeId: id } },
        create: {
          scopeType,
          scopeId: id,
          open: targetOpen,
          openedBy: actorRef,
        },
        update: {
          open: targetOpen,
          openedBy: actorRef,
          openedAt: new Date(),
        },
      });
    }

    const after = await this.exposureOf(type, id, governed.sourceId);
    if (before.open !== after.open || before.overridden !== after.overridden) {
      const describe = (state: DataConnectionExposureDto) =>
        type === 'asset' && state.overridden
          ? `${state.open ? 'open' : 'closed'} (override)`
          : state.open
            ? 'open'
            : 'closed';
      void this.audit.record({
        actor: this.actors.current(),
        channel: 'rest',
        capability: 'asset.govern',
        operation: after.open
          ? 'data-connections.open'
          : 'data-connections.close',
        entityType: type,
        entityId: id,
        entityName: governed.name,
        resources: [
          DATA_RESOURCE,
          ...(type === 'asset'
            ? [assetResource(id), sourceResource(governed.sourceId)]
            : [sourceResource(id)]),
        ],
        fields: ['sqlConnections'],
        changes: [
          {
            field: 'SQL connections',
            from: describe(before),
            to: describe(after),
          },
        ],
      });
    }
    return after;
  }

  /**
   * Closing a table, or a source with tables not opened on their own, is
   * refused while a draft or active Data Product Output Port open to SQL
   * connections reads one of them.
   */
  private async assertNoLiveDatasetReads(
    type: 'asset' | 'source',
    id: string,
  ): Promise<void> {
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: {
        ...(type === 'asset' ? { inputs: { has: id } } : {}),
        NOT: { version: { is: { status: 'retired' } } },
      },
      select: {
        id: true,
        dataProductId: true,
        backingAssetId: true,
        portName: true,
        inputs: true,
        dataProduct: {
          select: {
            slug: true,
            lifecycleStatus: true,
          },
        },
        backingAsset: {
          select: {
            sourceId: true,
            governance: { select: { status: true } },
          },
        },
      },
    });
    const published = ports.flatMap(({ backingAssetId, backingAsset, ...p }) =>
      backingAssetId && backingAsset
        ? [{ ...p, backingAssetId, backingAsset }]
        : [],
    );
    const live = published.filter(
      (p) =>
        !WINDING_DOWN.has(p.dataProduct.lifecycleStatus.toLowerCase()) &&
        !WINDING_DOWN.has(
          (p.backingAsset.governance?.status ?? 'DRAFT').toLowerCase(),
        ),
    );
    if (!live.length) return;
    const open = await this.open();
    let reading = live.filter((p) =>
      isOpenToConnections(open, {
        assetId: p.backingAssetId,
        sourceId: p.backingAsset.sourceId,
      }),
    );
    if (type === 'source' && reading.length) {
      const closing = new Set(
        (
          await this.prisma.asset.findMany({
            where: {
              id: { in: [...new Set(reading.flatMap((p) => p.inputs))] },
              sourceId: id,
            },
            select: { id: true },
          })
        )
          .map((a) => a.id)
          .filter(
            (assetId) =>
              !open.openAssetIds.includes(assetId) &&
              !open.closedAssetIds.includes(assetId),
          ),
      );
      reading = reading.filter((p) => p.inputs.some((i) => closing.has(i)));
    }
    if (!reading.length) return;
    const names = reading.map(
      (p) => `products.${p.dataProduct.slug}.${p.portName}`,
    );
    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: 'DATA_PRODUCTS_READ_TABLE',
      message: `Data Products open to SQL connections read ${type === 'asset' ? 'this table' : 'tables of this source'}: ${names.join(', ')}. Deprecate or retire them, or close them to SQL connections, first.`,
      products: reading.map((p) => ({
        dataProductId: p.dataProductId,
        outputPortId: p.id,
        backingAssetId: p.backingAssetId,
        sqlName: `products.${p.dataProduct.slug}.${p.portName}`,
      })),
    });
  }

  /** A Data Product Output Port opens to SQL connections only once all its Input Ports are open. */
  private async assertDatasetInputsOpen(assetId: string): Promise<void> {
    const port = await this.prisma.dataProductOutputPort.findUnique({
      where: { backingAssetId: assetId },
      select: { inputs: true },
    });
    if (!port?.inputs.length) return;
    const [open, inputs] = await Promise.all([
      this.open(),
      this.prisma.asset.findMany({
        where: { id: { in: port.inputs } },
        select: { id: true, sourceId: true },
      }),
    ]);
    const closedIds = port.inputs.filter((inputId) => {
      const input = inputs.find((a) => a.id === inputId);
      return !(
        input &&
        isOpenToConnections(open, {
          assetId: inputId,
          sourceId: input.sourceId,
        })
      );
    });
    if (!closedIds.length) return;
    const names = await this.names({ sourceIds: [], assetIds: closedIds });
    const list = closedIds.map((inputId) => {
      const item = names.get(`asset:${inputId}`);
      return item?.sqlName ?? item?.name ?? inputId;
    });
    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: 'OUTPUT_PORT_INPUTS_CLOSED',
      message: `Its Input Port tables must be open to SQL connections first: ${list.join(', ')}.`,
    });
  }

  /** Everything open to SQL connections, for Settings. */
  async listExposures(): Promise<DataConnectionExposureItemDto[]> {
    const rows = await this.prisma.dataConnectionExposure.findMany({
      where: { open: true },
      orderBy: { openedAt: 'desc' },
    });
    const openRows = rows.filter((r) => r.open !== false);
    const names = await this.names(splitScoped(openRows));
    return openRows.flatMap((r) => {
      const type = r.scopeType === 'ASSET' ? 'asset' : 'source';
      const item = names.get(`${type}:${r.scopeId}`);
      return item
        ? [{ ...item, openedBy: r.openedBy, openedAt: r.openedAt }]
        : [];
    });
  }

  /**
   * What the caller may put in a connection: the sources and tables they may
   * query that are open to SQL connections.
   */
  async reachable(): Promise<DataConnectionReachableSourceDto[]> {
    const [catalog, open] = await Promise.all([
      this.catalog.catalog(),
      this.open(),
    ]);
    const openSources = new Set(open.openSourceIds);
    return catalog.sources
      .map((source) => ({
        id: source.id,
        name: source.name,
        sqlName: source.sqlName,
        open: openSources.has(source.id),
        tables: source.tables
          .filter(
            (t) =>
              t.canQuery &&
              isOpenToConnections(open, {
                assetId: t.assetId,
                sourceId: source.id,
              }),
          )
          .map((t) => ({ id: t.assetId, name: t.name, sqlName: t.sqlName })),
      }))
      .filter((source) => source.tables.length > 0);
  }

  /**
   * A named scope (sources or tables) must exist and be open to SQL
   * connections; for one's own connection the caller must also be able to
   * query it. A scope naming nothing is decided by the caller's rights, not
   * here.
   */
  async assertNamedScope(
    scope: ScopeIds,
    options: { mustQuery: boolean },
  ): Promise<void> {
    const productIds = scope.dataProductIds ?? [];
    const [open, assets, sources, products] = await Promise.all([
      this.open(),
      this.prisma.asset.findMany({
        where: { id: { in: scope.assetIds } },
        select: { id: true, sourceId: true, name: true },
      }),
      this.prisma.source.findMany({
        where: { id: { in: scope.sourceIds } },
        select: { id: true, name: true },
      }),
      productIds.length
        ? this.prisma.dataProduct.findMany({
            where: { id: { in: productIds } },
            select: {
              id: true,
              name: true,
              slug: true,
              sqlGatewayOpen: true,
              outputPorts: {
                select: {
                  backingAssetId: true,
                  backingAsset: { select: { sourceId: true } },
                },
              },
            },
          })
        : Promise.resolve(
            [] as Array<{
              id: string;
              name: string;
              slug: string;
              sqlGatewayOpen: boolean;
              outputPorts: Array<{
                backingAssetId: string | null;
                backingAsset: { sourceId: string } | null;
              }>;
            }>,
          ),
    ]);
    if (
      assets.length !== scope.assetIds.length ||
      sources.length !== scope.sourceIds.length ||
      products.length !== productIds.length
    ) {
      throw new BadRequestException(
        'A Data Product, source or table in the scope does not exist.',
      );
    }
    const openSources = new Set(open.openSourceIds);
    const closed = [
      ...sources.filter((s) => !openSources.has(s.id)).map((s) => s.name),
      ...assets
        .filter(
          (a) =>
            !isOpenToConnections(open, {
              assetId: a.id,
              sourceId: a.sourceId,
            }),
        )
        .map((a) => a.name),
      ...products
        .filter(
          (p) =>
            !p.sqlGatewayOpen &&
            !p.outputPorts.some(
              (op) =>
                op.backingAssetId &&
                op.backingAsset &&
                isOpenToConnections(open, {
                  assetId: op.backingAssetId,
                  sourceId: op.backingAsset.sourceId,
                }),
            ),
        )
        .map((p) => p.name),
    ];
    if (closed.length) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'SCOPE_NOT_OPEN',
        message: `Not open to SQL connections: ${closed.join(', ')}. Its owner, a steward or an admin opens it on its Governance or Access tab.`,
      });
    }
    if (!options.mustQuery) return;
    const reachable = new Set(
      (await this.reachable()).flatMap((s) => [
        `source:${s.id}`,
        ...s.tables.map((t) => `asset:${t.id}`),
      ]),
    );
    const unreadable = [
      ...sources.filter((s) => !reachable.has(`source:${s.id}`)),
      ...assets.filter((a) => !reachable.has(`asset:${a.id}`)),
      ...products.filter(
        (p) =>
          !p.outputPorts.some((op) =>
            reachable.has(`asset:${op.backingAssetId}`),
          ),
      ),
    ].map((item) => item.name);
    if (unreadable.length) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'SCOPE_NOT_OPEN',
        message: `You cannot query ${[...new Set(unreadable)].join(', ')}.`,
      });
    }
  }

  /** Names (and SQL names for tables/products) keyed `type:id`. */
  async names(
    scope: ScopeIds,
  ): Promise<Map<string, DataConnectionScopeItemDto>> {
    const productIds = scope.dataProductIds ?? [];
    const [sources, assets, tables, products] = await Promise.all([
      scope.sourceIds.length
        ? this.prisma.source.findMany({
            where: { id: { in: scope.sourceIds } },
            select: { id: true, name: true },
          })
        : [],
      scope.assetIds.length
        ? this.prisma.asset.findMany({
            where: { id: { in: scope.assetIds } },
            select: { id: true, name: true },
          })
        : [],
      scope.assetIds.length
        ? this.catalog.tables().then((cached) => cached.tables)
        : Promise.resolve([] as { assetId: string; sqlName: string }[]),
      productIds.length
        ? this.prisma.dataProduct.findMany({
            where: { id: { in: productIds } },
            select: { id: true, name: true, slug: true },
          })
        : [],
    ]);
    const sqlNames = new Map<string, string>(
      tables.map((t) => [t.assetId, t.sqlName]),
    );
    const out = new Map<string, DataConnectionScopeItemDto>();
    for (const source of sources) {
      out.set(`source:${source.id}`, {
        type: 'source',
        id: source.id,
        name: source.name,
      });
    }
    for (const asset of assets) {
      const sqlName = sqlNames.get(asset.id);
      out.set(`asset:${asset.id}`, {
        type: 'asset',
        id: asset.id,
        name: asset.name,
        ...(sqlName ? { sqlName } : {}),
      });
    }
    for (const product of products) {
      out.set(`data_product:${product.id}`, {
        type: 'data_product',
        id: product.id,
        name: product.name,
        sqlName: `products.${product.slug}`,
      });
    }
    return out;
  }
}
