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
import {
  groupPrincipal,
  withConsentedAssets,
  type DataPrincipal,
} from './data-principal';
import { DEFAULT_MASK, type ColumnMask, type MaskKind } from './column-masks';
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
    | 'output_port_consent_refused'
    | 'output_port_consent_pending'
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
   * Output columns that arrive hashed, or cut to their last four, already:
   * every input column they come from has that mask in the owning group's
   * view. The same mask again would spoil the value: a hash of a hash no
   * longer joins, and a last-four value is short enough to be redacted whole.
   */
  premasked: PremaskedColumn[];
  /** Where each output column comes from, as recorded when it was saved. */
  described: DatasetColumn[];
}

/** The masks that change a value they have masked before. */
const NOT_REPEATABLE = ['hash', 'partial'] as const;

export interface PremaskedColumn {
  column: string;
  mask: (typeof NOT_REPEATABLE)[number];
}

/** {@link ResolvedOutputPort.premasked} from the port's lineage and inputs. */
export function premaskedColumns(
  columns: readonly DatasetColumn[],
  inputs: readonly OutputPortInput[],
): PremaskedColumn[] {
  const key = (assetId: string, column: string) =>
    `${assetId}\u0000${column.toLowerCase()}`;
  const maskOf = new Map<string, string | undefined>();
  for (const { table } of inputs) {
    for (const mask of table.masks ?? []) {
      if (mask.action === 'mask') {
        maskOf.set(key(table.assetId, mask.column), mask.mask);
      }
    }
  }
  return columns.flatMap((column) => {
    if (!column.traced || !column.upstreams.length) return [];
    const mask = NOT_REPEATABLE.find((kind) =>
      column.upstreams.every(
        (u) => maskOf.get(key(u.assetId, u.column)) === kind,
      ),
    );
    return mask ? [{ column: column.name, mask }] : [];
  });
}

/**
 * Columns whose values were masked on their way into the port: a column they
 * come from is one the owning group itself reads masked. One is enough: an
 * amount less a masked discount is no longer the right amount. The reader's
 * own masks do not say this when they are the same mask
 * ({@link withoutRepeatedMasks}), or when the reader reads the port in clear.
 * The metric check (docs/prd/semantic_layer/02 §3) has to know. An aggregate
 * is left out: counting hashed values is right, and the owner's check shows
 * what became of the others.
 */
export function arrivingMasks(
  port: Pick<ResolvedOutputPort, 'inputs' | 'described'>,
): ColumnMask[] {
  const key = (assetId: string, column: string) =>
    `${assetId}\u0000${column.toLowerCase()}`;
  const maskOf = new Map<string, MaskKind>();
  for (const { table, nested } of port.inputs) {
    for (const mask of [
      ...(nested ? arrivingMasks(nested) : []),
      ...(table.masks ?? []),
    ]) {
      if (mask.action !== 'mask') continue;
      const at = key(table.assetId, mask.column);
      const before = maskOf.get(at);
      // A hash of something already spoiled does not repair it.
      if (!before || before === 'hash') {
        maskOf.set(at, mask.mask ?? DEFAULT_MASK);
      }
    }
  }
  return port.described.flatMap(({ name, transform, upstreams }) => {
    if (transform === 'AGGREGATED' || !upstreams.length) return [];
    const masks = upstreams.map((up) => maskOf.get(key(up.assetId, up.column)));
    const spoiled = masks.filter((mask) => mask !== undefined);
    if (!spoiled.length) return [];
    // Hashes mixed with clear values are no hashes: the same person could be
    // in there twice, so not even counting them is safe.
    const mask =
      spoiled.find((one) => one !== 'hash') ??
      (spoiled.length === masks.length ? 'hash' : 'redact');
    return [{ column: name, action: 'mask' as const, mask }];
  });
}

/**
 * A port's table without the reader's mask on columns that arrive with that
 * same mask (§5.12). Any other mask stays, so a stricter one still applies.
 */
export function withoutRepeatedMasks(
  table: CatalogTable,
  premasked: readonly PremaskedColumn[],
): CatalogTable {
  if (!table.masks?.length || !premasked.length) return table;
  const arrivesAs = new Map(
    premasked.map(({ column, mask }) => [column.toLowerCase(), mask]),
  );
  return {
    ...table,
    masks: table.masks.filter(
      (mask) =>
        mask.action !== 'mask' ||
        !mask.mask ||
        arrivesAs.get(mask.column.toLowerCase()) !== mask.mask,
    ),
  };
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

/**
 * Whether an owner said no to this input, or their approval has ended. Asking
 * again does not reopen it: the earlier answer (`decidedAt`) stands until the
 * owner gives a new one.
 */
export function consentRefused(
  answer: {
    status: string;
    decidedAt?: Date | null;
    expiresAt?: Date | null;
  },
  now: Date = new Date(),
): boolean {
  return (
    answer.status === 'rejected' ||
    (answer.status === 'pending' && Boolean(answer.decidedAt)) ||
    consentEnded(answer, now)
  );
}

/** An owner's approval given while another team ran the product. */
export function consentForOtherTeam(
  answer: { status: string; approvedOwningGroupId?: string | null },
  owningGroupId: string,
): boolean {
  return (
    (answer.status === 'approved' || answer.status === 'auto_approved') &&
    Boolean(answer.approvedOwningGroupId) &&
    answer.approvedOwningGroupId !== owningGroupId
  );
}

/** An owner's approval that ran until a date that has passed. */
export function consentEnded(
  answer: { status: string; expiresAt?: Date | null },
  now: Date = new Date(),
): boolean {
  return (
    answer.status === 'approved' &&
    Boolean(answer.expiresAt) &&
    answer.expiresAt!.getTime() <= now.getTime()
  );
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
 * Expands Data Product Output Ports (and the upstream Output Ports they are
 * built on) on every read (RFC-DP-001): checks retirement, Input Port upstream
 * owner blocks, that the product may read each input (its owning group can, or
 * the table's owner consented), and SQL connection exposure before returning
 * the execution plan for the DuckDB worker.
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

  /**
   * The catalog as a group sees it (null when the group is gone), with the
   * tables consented to one of its Data Products when `consented` names them.
   */
  async catalogForGroup(
    groupId: string,
    consented: readonly string[] = [],
  ): Promise<QueryCatalog | null> {
    const principal = await this.principalForGroup(groupId);
    return principal
      ? this.catalog.catalog(withConsentedAssets(principal, consented))
      : null;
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
            inputConsents: {
              select: {
                assetId: true,
                status: true,
                decidedAt: true,
                expiresAt: true,
                approvedOwningGroupId: true,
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
        version: { select: { version: true, status: true } },
        backingAsset: {
          select: {
            name: true,
            governance: { select: { status: true } },
          },
        },
      },
    });
    if (!row || !row.owningGroupId) {
      return {
        refused: {
          code: 'output_port_not_found',
          message: 'This Data Product Output Port has no definition.',
        },
      };
    }
    const owningGroupId = row.owningGroupId;

    const sqlName = `products.${row.dataProduct.slug}.${row.portName}`;
    if (
      row.dataProduct.lifecycleStatus === 'retired' ||
      row.backingAsset?.governance?.status === 'RETIRED'
    ) {
      return {
        refused: {
          code: 'data_product_retired',
          message: `${sqlName} is retired and no longer shared.`,
        },
      };
    }

    if (row.version?.status === 'retired') {
      return {
        refused: {
          code: 'data_product_retired',
          message: `${sqlName} is retired: it was version ${row.version.version} of this Data Product. Read the main version instead.`,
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

    // Consent is the product's, not the group's: a catalog per pair, so one
    // product's tables never open for another one of the same team.
    const answers = (row.dataProduct.inputConsents ?? []).filter((c) =>
      inputAssetIds.includes(c.assetId),
    );
    if (answers.some((answer) => consentRefused(answer))) {
      return {
        refused: {
          code: 'output_port_consent_refused',
          message: answers.some((answer) => consentEnded(answer))
            ? `${sqlName} cannot be read: an owner's approval to use one of its tables has ended.`
            : `${sqlName} cannot be read: an owner does not allow it to use one of its tables.`,
        },
      };
    }
    // An approval is for the team it was given to. After a move the port
    // waits for the owner to agree to the new team, even when that team may
    // read the table on its own: reading a table is not republishing it to
    // the product's readers (a new product of that team would be asked too).
    const forOtherTeam = new Set(
      answers
        .filter((answer) => consentForOtherTeam(answer, owningGroupId))
        .map((answer) => answer.assetId),
    );
    if (forOtherTeam.size) {
      return {
        refused: {
          code: 'output_port_consent_pending',
          message: `${sqlName} is paused: the owner of one of its tables has not yet agreed that the team now running it shares it.`,
        },
      };
    }
    const consented = answers
      .filter((c) => c.status === 'approved' || c.status === 'auto_approved')
      .map((c) => c.assetId);
    const catalogKey = consented.length
      ? `${owningGroupId}:${row.dataProduct.id}:${row.id}`
      : owningGroupId;
    if (!groupCatalogs.has(catalogKey)) {
      groupCatalogs.set(
        catalogKey,
        await this.catalogForGroup(owningGroupId, consented),
      );
    }
    const catalog = groupCatalogs.get(catalogKey) ?? null;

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
      // An approval for another team was refused above, before this.
      const reason = !catalog
        ? 'Its owning group no longer exists in this workspace.'
        : `It may no longer read ${missing.join(', ')}.`;
      await this.markUnavailable(
        row.dataProduct.id,
        row.id,
        backingAssetId,
        owningGroupId,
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

    // An external port's table is checked against its contract after every
    // scan (drift, a gone table, a restricted upstream): that check, not a
    // read, says when it is right again.
    if (row.portType === 'external_table' && row.unavailableAt) {
      return {
        refused: {
          code: 'output_port_inputs_unavailable',
          message: `${sqlName} cannot be read: ${row.unavailableWhy ?? 'its table no longer matches what it shares.'}`,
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
    const sql = row.sqlDefinition ?? '';

    if (!sql.trim()) {
      return {
        refused: {
          code: 'output_port_not_found',
          message: `${sqlName} has no SQL definition.`,
        },
      };
    }

    return {
      port: {
        outputPortId: row.id,
        dataProductId: row.dataProduct.id,
        assetId: backingAssetId,
        sqlName,
        sql,
        columns: columns.map((c) => c.name),
        inputs,
        premasked: premaskedColumns(columns, inputs),
        described: columns,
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
