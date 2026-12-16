import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../prisma.service';
import { ActorContextService } from '../identity/actor-context.service';
import { IDENTITY } from '../identity/identity.tokens';
import type { IdentityService } from '../identity/identity.service';
import {
  QueryCatalogService,
  type CatalogSource,
  type CatalogTable,
  type QueryCatalog,
} from './query-catalog.service';
import { groupPrincipal, type DataPrincipal } from './data-principal';
import { parseDatasetColumns, type DatasetColumn } from './dataset-floor';
import {
  CLS_CONNECTION_SCOPE,
  openAndUnblocked,
  type ConnectionScope,
} from './connection-scope';

/** Why a Data Product Output Port cannot be read right now (RFC-DP-001). */
export interface OutputPortRefusal {
  code:
    | 'output_port_not_found'
    | 'data_product_retired'
    | 'output_port_blocked'
    | 'output_port_inputs_unavailable'
    | 'output_port_inputs_closed'
    | 'cyclic_data_product_dependency';
  message: string;
}

/** One input of an Output Port, as the query worker reads it (owning group's view). */
export interface OutputPortInput {
  source: CatalogSource;
  table: CatalogTable;
  /** Present when this input is itself a chained upstream Data Product Output Port. */
  nested?: ResolvedOutputPort;
}

export interface ResolvedOutputPort {
  outputPortId: string;
  dataProductId: string;
  assetId: string;
  sqlName: string;
  sql: string;
  /** Output columns recorded when the port was saved (any other is hidden). */
  columns: string[];
  inputs: OutputPortInput[];
  /**
   * Output columns that arrive hashed already: every input column they come
   * from is hashed in the owning group's view. A reader's hash on top would
   * double-hash the value and break workspace-wide joinability.
   */
  prehashed: string[];
}

/** {@link ResolvedOutputPort.prehashed} from the port's lineage and inputs. */
export function prehashedColumns(
  columns: readonly DatasetColumn[],
  inputs: readonly OutputPortInput[],
): string[] {
  const hashed = new Set<string>();
  for (const { table } of inputs) {
    for (const mask of table.masks ?? []) {
      if (mask.action === 'mask' && mask.mask === 'hash') {
        hashed.add(`${table.assetId}\u0000${mask.column.toLowerCase()}`);
      }
    }
  }
  return columns
    .filter(
      (column) =>
        column.traced &&
        column.upstreams.length > 0 &&
        column.upstreams.every((u) =>
          hashed.has(`${u.assetId}\u0000${u.column.toLowerCase()}`),
        ),
    )
    .map((column) => column.name);
}

/** Collect every leaf physical source needed across a tree of resolved Output Ports. */
export function collectLeafSources(
  ports: readonly ResolvedOutputPort[],
  out = new Map<string, { id: string; sqlName: string }>(),
): Map<string, { id: string; sqlName: string }> {
  for (const port of ports) {
    for (const input of port.inputs) {
      if (input.nested) {
        collectLeafSources([input.nested], out);
      } else {
        out.set(input.source.id, {
          id: input.source.id,
          sqlName: input.source.sqlName,
        });
      }
    }
  }
  return out;
}

/** True if any input (or nested chained input) in the resolved tree has column masks. */
export function resolvedHasMasks(
  ports: readonly ResolvedOutputPort[],
): boolean {
  return ports.some((port) =>
    port.inputs.some(
      (input) =>
        Boolean(input.table.masks?.length) ||
        (input.nested ? resolvedHasMasks([input.nested]) : false),
    ),
  );
}

/** Build deterministic projection SQL for a `governed_table` Output Port. */
export function governedTableSql(
  sourceSqlName: string,
  columns: readonly DatasetColumn[],
  selectedColumns?: readonly string[] | null,
): string {
  const names =
    selectedColumns && selectedColumns.length
      ? selectedColumns
      : columns.map((c) => c.name);
  const projection = names.length
    ? names.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ')
    : '*';
  return `SELECT ${projection} FROM ${sourceSqlName}`;
}

/** Told when an Output Port's owning group has lost an Input Port (notify once). */
export type UnavailablePortListener = (event: {
  dataProductId: string;
  outputPortId: string;
  backingAssetId: string;
  owningGroupId: string;
  reason: string;
}) => Promise<void> | void;

/**
 * Expands Data Product Output Ports (`live_sql`, `governed_table`, and chained
 * upstream Output Ports) on every read (RFC-DP-001): checks retirement, Input
 * Port upstream owner blocks, live owning-group read rights, and SQL connection
 * exposure before returning the execution plan for the DuckDB worker.
 */
@Injectable()
export class DataProductResolver {
  private readonly logger = new Logger(DataProductResolver.name);
  private readonly listeners: UnavailablePortListener[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: QueryCatalogService,
    private readonly actors: ActorContextService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Optional() private readonly cls?: ClsService,
  ) {}

  private connection(): ConnectionScope | undefined {
    return this.cls?.isActive()
      ? this.cls.get<ConnectionScope | undefined>(CLS_CONNECTION_SCOPE)
      : undefined;
  }

  onUnavailable(listener: UnavailablePortListener): void {
    this.listeners.push(listener);
  }

  /** A group's rights in the current workspace, or null when it has none. */
  async principalForGroup(groupId: string): Promise<DataPrincipal | null> {
    const workspaceId = this.actors.workspaceId();
    if (!workspaceId) return null;
    const access = await this.identity.groupAccessIn(groupId, workspaceId);
    if (!access) return null;
    return groupPrincipal({ groupId, ...access });
  }

  /** The catalog as a group sees it (null when the group is gone). */
  async catalogForGroup(groupId: string): Promise<QueryCatalog | null> {
    const principal = await this.principalForGroup(groupId);
    return principal ? this.catalog.catalog(principal) : null;
  }

  async resolve(
    backingAssetIds: readonly string[],
  ): Promise<{ ports: ResolvedOutputPort[] } | { refused: OutputPortRefusal }> {
    if (!backingAssetIds.length) return { ports: [] };
    const groupCatalogs = new Map<string, QueryCatalog | null>();
    const connection = this.connection();
    const out: ResolvedOutputPort[] = [];
    for (const backingAssetId of backingAssetIds) {
      const result = await this.resolveOne(
        backingAssetId,
        groupCatalogs,
        connection,
        new Set<string>(),
      );
      if ('refused' in result) return result;
      out.push(result.port);
    }
    return { ports: out };
  }

  private async resolveOne(
    backingAssetId: string,
    groupCatalogs: Map<string, QueryCatalog | null>,
    connection: ConnectionScope | undefined,
    visiting: Set<string>,
  ): Promise<{ port: ResolvedOutputPort } | { refused: OutputPortRefusal }> {
    if (visiting.has(backingAssetId)) {
      return {
        refused: {
          code: 'cyclic_data_product_dependency',
          message:
            'Cyclic Data Product dependency detected while expanding Output Ports.',
        },
      };
    }
    visiting.add(backingAssetId);

    const row = await this.prisma.dataProductOutputPort.findUnique({
      where: { backingAssetId },
      include: {
        dataProduct: {
          select: {
            id: true,
            slug: true,
            name: true,
            lifecycleStatus: true,
            blocks: {
              where: { liftedAt: null },
              select: {
                scopeType: true,
                scopeId: true,
              },
            },
          },
        },
        inputPorts: {
          where: { derivationMode: 'auto_derived' },
          select: {
            id: true,
            inputKind: true,
            sourceAssetId: true,
            upstreamOutputPortId: true,
            isBlocked: true,
            owningGroupHasAccess: true,
            sourceAsset: {
              select: { sourceId: true },
            },
          },
        },
        backingAsset: {
          select: {
            name: true,
            governance: { select: { status: true } },
          },
        },
      },
    });
    if (!row) {
      return {
        refused: {
          code: 'output_port_not_found',
          message: 'This Data Product Output Port has no definition.',
        },
      };
    }

    const sqlName = `products.${row.dataProduct.slug}.${row.portName}`;
    if (
      row.dataProduct.lifecycleStatus === 'retired' ||
      row.backingAsset.governance?.status === 'RETIRED'
    ) {
      return {
        refused: {
          code: 'data_product_retired',
          message: `${sqlName} is retired and no longer shared.`,
        },
      };
    }

    const inputAssetIds = row.inputs.length
      ? row.inputs
      : row.inputPorts
          .map((ip) => ip.sourceAssetId)
          .filter((id): id is string => Boolean(id));

    const activeBlocks = row.dataProduct.blocks ?? [];
    const blockedAssetIds = new Set(
      activeBlocks.filter((b) => b.scopeType === 'asset').map((b) => b.scopeId),
    );
    const blockedSourceIds = new Set(
      activeBlocks
        .filter((b) => b.scopeType === 'source')
        .map((b) => b.scopeId),
    );

    const blockedMessage = `${sqlName} is blocked by an owner of one of its Input Ports.`;
    if (
      row.inputPorts.some((ip) => ip.isBlocked) ||
      inputAssetIds.some((id) => blockedAssetIds.has(id)) ||
      (blockedSourceIds.size > 0 &&
        row.inputPorts.some(
          (ip) =>
            ip.sourceAsset?.sourceId &&
            blockedSourceIds.has(ip.sourceAsset.sourceId),
        ))
    ) {
      return {
        refused: {
          code: 'output_port_blocked',
          message: blockedMessage,
        },
      };
    }

    if (!groupCatalogs.has(row.owningGroupId)) {
      groupCatalogs.set(
        row.owningGroupId,
        await this.catalogForGroup(row.owningGroupId),
      );
    }
    const catalog = groupCatalogs.get(row.owningGroupId) ?? null;

    const inputs: OutputPortInput[] = [];
    const missing: string[] = [];
    const inputAccessUpdates: { id: string; hasAccess: boolean }[] = [];
    const inputPortByAsset = new Map(
      row.inputPorts
        .filter((ip) => ip.sourceAssetId)
        .map((ip) => [ip.sourceAssetId!, ip] as const),
    );

    for (const inputId of inputAssetIds) {
      const found = catalog ? findTable(catalog, inputId) : null;
      if (found && blockedSourceIds.has(found.source.id)) {
        return {
          refused: {
            code: 'output_port_blocked',
            message: blockedMessage,
          },
        };
      }
      const ipRow = inputPortByAsset.get(inputId);
      if (found && found.table.canQuery && found.table.location) {
        let nested: ResolvedOutputPort | undefined;
        if (found.table.location.kind === 'dataset') {
          const upstream = await this.resolveOne(
            found.table.assetId,
            groupCatalogs,
            connection,
            new Set(visiting),
          );
          if ('refused' in upstream) return upstream;
          nested = upstream.port;
        }
        inputs.push({ ...found, ...(nested ? { nested } : {}) });
        if (ipRow && !ipRow.owningGroupHasAccess) {
          inputAccessUpdates.push({ id: ipRow.id, hasAccess: true });
        }
      } else {
        missing.push(found?.table.sqlName ?? inputId);
        if (ipRow && ipRow.owningGroupHasAccess) {
          inputAccessUpdates.push({ id: ipRow.id, hasAccess: false });
        }
      }
    }

    if (inputAccessUpdates.length) {
      await Promise.all(
        inputAccessUpdates.map((upd) =>
          this.prisma.dataProductInputPort
            .update({
              where: { id: upd.id },
              data: {
                owningGroupHasAccess: upd.hasAccess,
                lastCheckedAt: new Date(),
              },
            })
            .catch(() => undefined),
        ),
      );
    }

    if (!catalog || missing.length) {
      const reason = !catalog
        ? 'Its owning group no longer exists in this workspace.'
        : `Its owning group can no longer query ${missing.join(', ')}.`;
      await this.markUnavailable(
        row.dataProduct.id,
        row.id,
        row.backingAssetId,
        row.owningGroupId,
        row.unavailableAt,
        reason,
      );
      return {
        refused: {
          code: 'output_port_inputs_unavailable',
          message: `${sqlName} cannot be read: ${reason}`,
        },
      };
    }

    const closed = connection
      ? inputs.filter(
          (inp) => !inp.nested && !openAndUnblocked(connection, inp.table),
        )
      : [];
    if (closed.length) {
      const names = closed.map(({ table }) => table.sqlName).join(', ');
      return {
        refused: {
          code: 'output_port_inputs_closed',
          message: `${sqlName} cannot be read over SQL connections: ${names} ${closed.length === 1 ? 'is' : 'are'} not open to them.`,
        },
      };
    }

    if (row.unavailableAt || row.runtimeStatus === 'unavailable') {
      await this.prisma.dataProductOutputPort
        .update({
          where: { id: row.id },
          data: {
            unavailableAt: null,
            unavailableWhy: null,
            runtimeStatus: 'ok',
          },
        })
        .catch(() => undefined);
    }

    const columns = parseDatasetColumns(row.columns);
    const sql =
      row.portType === 'governed_table'
        ? governedTableSql(
            inputs[0]?.table.sqlName ?? '',
            columns,
            row.selectedColumns,
          )
        : (row.sqlDefinition ?? '');

    if (!sql.trim()) {
      return {
        refused: {
          code: 'output_port_not_found',
          message: `${sqlName} has no SQL or governed table definition.`,
        },
      };
    }

    return {
      port: {
        outputPortId: row.id,
        dataProductId: row.dataProduct.id,
        assetId: row.backingAssetId,
        sqlName,
        sql,
        columns: columns.map((c) => c.name),
        inputs,
        prehashed: prehashedColumns(columns, inputs),
      },
    };
  }

  private async markUnavailable(
    dataProductId: string,
    outputPortId: string,
    backingAssetId: string,
    owningGroupId: string,
    since: Date | null,
    reason: string,
  ): Promise<void> {
    if (since) return; // notify once per outage
    await this.prisma.dataProductOutputPort
      .update({
        where: { id: outputPortId },
        data: {
          unavailableAt: new Date(),
          unavailableWhy: reason,
          runtimeStatus: 'unavailable',
        },
      })
      .catch(() => undefined);
    for (const listener of this.listeners) {
      try {
        await listener({
          dataProductId,
          outputPortId,
          backingAssetId,
          owningGroupId,
          reason,
        });
      } catch (error) {
        this.logger.warn(
          `Could not report Data Product Output Port ${outputPortId} unavailable: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}

function findTable(
  catalog: QueryCatalog,
  assetId: string,
): { source: CatalogSource; table: CatalogTable } | null {
  for (const source of catalog.sources) {
    const table = source.tables.find((t) => t.assetId === assetId);
    if (table) return { source, table };
  }
  return null;
}
