import {
  governedDataScope,
  ownerDataScope,
} from '../governance/governance-filter';
import { CLS_PERSON, type ClsPerson } from '../identity/iam-access-policy';
import {
  deriveClassification,
  judgesWholeTable,
  protectedColumns,
  type Classification,
  type ColumnFindingGroup,
} from '../governance/governance-rules';
import {
  columnsAsSeen,
  effectiveColumnPolicy,
  jobMasks,
  toColumnMask,
  type ColumnMask,
  type ColumnPolicy,
  type MaskedColumn,
} from './column-masks';
import { clearScopeFor, readsInClear, type ClearScope } from './clear-scope';
import type { DataPrincipal } from './data-principal';
import {
  rowFilterAsSeen,
  rowFilterFor,
  selectsEveryRow,
  type RowFilter,
} from './row-filters';
import { personOf } from '../identity/actor-ref';
import {
  columnFloors,
  datasetColumnPolicy,
  parseDatasetColumns,
  stricterClassification,
  stricterPolicy,
  type ColumnFloor,
  type DatasetColumn,
  type FloorInputs,
} from './dataset-floor';
import {
  detectedColumn,
  FINDING_COLUMNS_JOIN,
  FINDING_LEVEL_FIELDS,
  FINDING_LEVEL_GROUP_BY,
  type FindingLevelFields,
} from '../utils/tabular-columns';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import {
  termsOfAssets,
  termsOfColumns,
  type TermRef,
} from '../glossary/asset-terms';
import { PrismaService } from '../prisma.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import { CLS_SCHEMA } from '../namespace/namespace.constants';
import {
  DATA_PRODUCT_SOURCE_TYPE,
  WORKFLOW_SOURCE_TYPE,
  QUERYABLE_SOURCE_TYPES,
  assignTableNames,
  isTableShaped,
  joinsDatabasesInSchema,
  readsRecords,
  TABLE_SHAPED_ASSET_KINDS,
  tableAddress,
  uniqueSourceSqlName,
  type TableLocation,
} from './sql-names';
import {
  publishedRuns,
  rowRulesHash,
  stricterNow,
  STRICTER_REASON,
  type PublishedRun,
  type ReadRules,
} from './workflow-results';
import {
  CLS_CONNECTION_SCOPE,
  connectionAllows,
  type ConnectionScope,
} from './connection-scope';

export interface CatalogRelation {
  fromAssetId: string;
  fromColumn?: string;
  toAssetId: string;
  toColumn?: string;
  constraintName?: string;
  cardinality?: '1-1' | '1-N' | 'N-1' | 'N-N';
}

export interface CatalogTable {
  assetId: string;
  sourceId: string;
  /** The asset's own name, as the rest of the app shows it. */
  name: string;
  schema: string;
  table: string;
  /** `<source>.<schema>.<table>`: what to type. */
  sqlName: string;
  /** As the person sees them: masked ones marked, hidden ones gone. */
  columns: (MaskedColumn & { term?: TermRef })[];
  /** What the table is about, for people who may read the glossary. */
  terms?: TermRef[];
  /** DuckDB can read it at all. */
  queryable: boolean;
  /** This person may query it (and the workspace answers SQL). */
  canQuery: boolean;
  reason?: string;
  location: TableLocation | null;
  /** Estimated row count from the last scan (omitted when row-filtered). */
  rowCount?: number;
  /** Columns governance hides from this person (DQ §5.8), by count. */
  hiddenColumns?: number;
  /**
   * The masked and hidden columns the query job applies for this person;
   * absent when they read the table in clear. Never sent to the browser.
   */
  masks?: ColumnMask[];
  /**
   * The rows this person reads (DQ §5.10): absent when they read every row
   * (no filtering on the table, or they answer for it). Only the rules for
   * them, never another group's.
   */
  rowFilter?: RowFilter;
}

export interface CatalogSource {
  id: string;
  name: string;
  type: string;
  sqlName: string;
  queryable: boolean;
  tables: CatalogTable[];
}

export interface QueryCatalog {
  /** Every table of the workspace, by role; false when only some are granted. */
  canQueryAll: boolean;
  limits: { maxRows: number; timeoutSeconds: number; exportMaxRows: number };
  sources: CatalogSource[];
  /** Governance-filtered foreign-key relations between visible tables/columns. */
  relations?: CatalogRelation[];
}

/** The most an admin can let workflows read at once (an INTEGER column). */
const MAX_WORKFLOW_ROWS = 2_000_000_000;

export interface QuerySettings {
  maxRows: number;
  timeoutSeconds: number;
  exportMaxRows: number;
  /** Rows one read of a workflow may deliver; null: as many as an export. */
  workflowMaxRows: number | null;
  updatedBy: string | null;
  updatedAt: Date | null;
}

interface CachedTables {
  at: number;
  sources: Omit<CatalogSource, 'tables'>[];
  tables: Omit<CatalogTable, 'canQuery'>[];
  relations?: CatalogRelation[];
  /** source id → what a workflow published there. */
  published: Map<string, PublishedRun>;
}

/** How long the table list of one workspace is reused (it changes with scans). */
const CACHE_MS = 30_000;

interface CachedClassifications {
  at: number;
  /** When the table list it is worked out for was built. */
  listedAt: number;
  /** asset id → column → what its open findings classify it as. */
  byAsset: Map<string, Map<string, Classification>>;
}

interface CachedUnmatched {
  at: number;
  /** When the table list it is worked out for was built. */
  listedAt: number;
  assetIds: Set<string>;
}

/** Why a table someone sees cannot be queried by them: only a grant is missing. */
export const LOCKED_REASON =
  'You need the Data reader role on this table or its source to query it.';
const UNMASKABLE_REASON =
  'Personal data or secrets in this table cannot be matched to a column, so they cannot be masked. Scan the source again, dismiss its findings if they are wrong, or ask to read it in clear.';

/** What a principal may query: {@link QueryCatalogService.scope}. */
export interface QueryScope {
  /** `data.query` on the workspace: every table but workflow results. */
  all: boolean;
  /** Sources that hold workflow results, which `all` does not open. */
  resultSourceIds: ReadonlySet<string>;
  sourceIds: ReadonlySet<string>;
  assetIds: ReadonlySet<string>;
  seeLocked: boolean;
}

/**
 * Whether a scope opens one table, or a whole source (`assetId` null). A
 * workflow's rows are what its owner may see, so reading the whole workspace
 * does not open them: their owner, stewards, and people given the table do
 * (docs/prd/WF-workflows.md rule 6).
 */
export function mayQuery(
  scope: Omit<QueryScope, 'seeLocked'>,
  target: { sourceId: string; assetId: string | null },
): boolean {
  return (
    (scope.all && !scope.resultSourceIds.has(target.sourceId)) ||
    scope.sourceIds.has(target.sourceId) ||
    (target.assetId !== null && scope.assetIds.has(target.assetId))
  );
}

/**
 * What a person can query in the current workspace (docs/prd/DQ-data-query.md §4).
 *
 * The table list is built from assets once per workspace and reused for a
 * short while; who can query what is decided per request, from the
 * capability set (a role on the whole workspace) and the grants on single
 * sources and tables.
 */
@Injectable()
export class QueryCatalogService {
  private readonly logger = new Logger(QueryCatalogService.name);
  private readonly cache = new Map<string, CachedTables>();
  private readonly classified = new Map<string, CachedClassifications>();
  private readonly unmatched = new Map<string, CachedUnmatched>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly actors: ActorContextService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
  ) {}

  async settings(): Promise<QuerySettings> {
    const row = await this.prisma.dataQuerySettings.findUnique({
      where: { id: 'default' },
    });
    return {
      maxRows: row?.maxRows ?? 10_000,
      timeoutSeconds: row?.timeoutSeconds ?? 120,
      exportMaxRows: row?.exportMaxRows ?? 1_000_000,
      workflowMaxRows: row?.workflowMaxRows ?? null,
      updatedBy: row?.updatedBy ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async updateSettings(input: {
    maxRows?: number;
    timeoutSeconds?: number;
    exportMaxRows?: number;
    /** Null: as many as an export. */
    workflowMaxRows?: number | null;
  }): Promise<QuerySettings> {
    const data = {
      ...(typeof input.maxRows === 'number'
        ? { maxRows: Math.min(Math.max(Math.trunc(input.maxRows), 1), 100_000) }
        : {}),
      ...(typeof input.timeoutSeconds === 'number'
        ? {
            timeoutSeconds: Math.min(
              Math.max(Math.trunc(input.timeoutSeconds), 5),
              900,
            ),
          }
        : {}),
      ...(typeof input.exportMaxRows === 'number'
        ? {
            exportMaxRows: Math.min(
              Math.max(Math.trunc(input.exportMaxRows), 1),
              10_000_000,
            ),
          }
        : {}),
      ...(input.workflowMaxRows === null
        ? { workflowMaxRows: null }
        : typeof input.workflowMaxRows === 'number'
          ? {
              workflowMaxRows: Math.min(
                Math.max(Math.trunc(input.workflowMaxRows), 1),
                MAX_WORKFLOW_ROWS,
              ),
            }
          : {}),
      updatedBy: this.actors.current().ref ?? null,
    };
    await this.prisma.dataQuerySettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', ...data },
      update: data,
    });
    return this.settings();
  }

  /** Forget the cached table list, e.g. after a source was renamed. */
  invalidate(): void {
    const schema = this.schema();
    if (schema) {
      this.cache.delete(schema);
      this.classified.delete(schema);
      this.unmatched.delete(schema);
    }
  }

  private schema(): string | undefined {
    return this.cls.isActive() ? this.cls.get<string>(CLS_SCHEMA) : undefined;
  }

  /**
   * The current request's person as a {@link DataPrincipal}: their
   * capabilities and resource grants in this workspace, their groups.
   */
  async requestPrincipal(): Promise<DataPrincipal> {
    const actor = this.actors.current();
    const capabilities = await this.policy.capabilities(actor);
    const person = this.cls.isActive()
      ? (this.cls.get<ClsPerson | undefined>(CLS_PERSON) ?? null)
      : null;
    return {
      ownerRef: personOf(actor.ref),
      person,
      capabilities,
      resourceGrants: (capability) =>
        this.policy.resourceGrants?.(capability) ?? {
          sourceIds: [],
          assetIds: [],
        },
    };
  }

  /**
   * Who may query what: everything, or the sources and tables granted. Ask it
   * about one table with {@link mayQuery}.
   */
  async scope(
    principal?: DataPrincipal,
    known?: Pick<CachedTables, 'published' | 'tables'>,
  ): Promise<QueryScope> {
    const [p, { published, tables }] = await Promise.all([
      principal ?? this.requestPrincipal(),
      known ?? this.tables(),
    ]);
    const grants = p.resourceGrants('data.query');
    const all = p.capabilities.has('data.query');
    // An owner reads the tables they own (GOV R3), without a grant.
    const owned = all
      ? { sourceIds: [], assetIds: [] }
      : await ownerDataScope(this.prisma, p.ownerRef);
    // Workflow results open to their owner and stewards, with or without
    // `data.query` on the workspace (docs/prd/WF-workflows.md rule 6).
    // Stewarding any other table gives no access to its rows (GOV R3).
    const governed = published.size
      ? await governedDataScope(this.prisma, p.person)
      : { sourceIds: [], assetIds: [] };
    const results = tables.filter(
      (table) =>
        published.has(table.sourceId) &&
        (governed.sourceIds.includes(table.sourceId) ||
          governed.assetIds.includes(table.assetId)),
    );
    return {
      all,
      resultSourceIds: new Set(published.keys()),
      sourceIds: new Set([...grants.sourceIds, ...owned.sourceIds]),
      assetIds: new Set([
        ...grants.assetIds,
        ...owned.assetIds,
        ...results.map((table) => table.assetId),
      ]),
      seeLocked: p.capabilities.has('asset.view'),
    };
  }

  /**
   * Who reads masked and hidden columns in clear (DQ §5.8): `data.unmask` on
   * the workspace (a role), on a source or table (an unmasked Data reader
   * grant), and the owners and stewards of what they govern.
   */
  async clearScope(principal?: DataPrincipal): Promise<ClearScope> {
    return clearScopeFor(
      this.prisma,
      principal ?? (await this.requestPrincipal()),
    );
  }

  /**
   * asset id → the rows the principal reads of each filtered table
   * (DQ §5.10); tables not in the map show every row. Read every time, like
   * the masks: a rule a steward removes stops applying at once. The tables
   * and sources the principal owns or stewards are left out: they see it all.
   */
  async rowFilters(principal?: DataPrincipal): Promise<Map<string, RowFilter>> {
    const policies = await this.prisma.assetRowPolicy.findMany({
      select: {
        assetId: true,
        asset: { select: { sourceId: true } },
        rules: { select: { principalRef: true, conditions: true } },
      },
    });
    const out = new Map<string, RowFilter>();
    if (!policies.length) return out;
    const person = principal
      ? principal.person
      : this.cls.isActive()
        ? (this.cls.get<ClsPerson | undefined>(CLS_PERSON) ?? null)
        : null;
    const governed = await governedDataScope(this.prisma, person);
    const everyRow = {
      sourceIds: new Set(governed.sourceIds),
      assetIds: new Set(governed.assetIds),
    };
    for (const policy of policies) {
      if (
        everyRow.assetIds.has(policy.assetId) ||
        everyRow.sourceIds.has(policy.asset.sourceId)
      ) {
        continue;
      }
      const filter = rowFilterFor(policy.rules, person?.groupIds ?? []);
      if (selectsEveryRow(filter)) continue;
      out.set(policy.assetId, filter);
    }
    return out;
  }

  /**
   * asset id → its masked and hidden columns, for people who do not read it
   * in clear. Stewards' settings are read every time (a column they hide is
   * hidden at once); what findings classify is reused like the table list.
   */
  async columnMasks(): Promise<Map<string, ColumnMask[]>> {
    const [derived, notes, datasets] = await Promise.all([
      this.derivedClassifications(),
      this.prisma.assetColumnAnnotation.findMany({
        where: {
          OR: [
            { access: { not: null } },
            { maskKind: { not: null } },
            { classification: { not: null } },
          ],
        },
        select: {
          assetId: true,
          columnName: true,
          access: true,
          maskKind: true,
          classification: true,
        },
      }),
      this.publishedPorts(),
    ]);
    const out = new Map<string, ColumnMask[]>();
    const add = (assetId: string, mask: ColumnMask | null) => {
      if (!mask) return;
      const list = out.get(assetId) ?? [];
      list.push(mask);
      out.set(assetId, list);
    };
    const portIds = new Set(datasets.map((d) => d.backingAssetId));
    const noted = new Set<string>();
    const noteOf = new Map<string, (typeof notes)[number]>();
    for (const note of notes) {
      noteOf.set(`${note.assetId}\u0000${note.columnName}`, note);
      // A Data Product Output Port's columns follow their inherited strict floor, below.
      if (portIds.has(note.assetId)) continue;
      noted.add(`${note.assetId}\u0000${note.columnName}`);
      const policy = effectiveColumnPolicy({
        access: note.access,
        maskKind: note.maskKind,
        classification:
          note.classification ??
          derived.get(note.assetId)?.get(note.columnName) ??
          null,
      });
      add(note.assetId, toColumnMask(note.columnName, policy));
    }
    for (const [assetId, columns] of derived) {
      if (portIds.has(assetId)) continue;
      for (const [column, classification] of columns) {
        if (noted.has(`${assetId}\u0000${column}`)) continue;
        const policy = effectiveColumnPolicy({
          access: null,
          maskKind: null,
          classification,
        });
        add(assetId, toColumnMask(column, policy));
      }
    }
    // RFC-DP-001: Output Port columns inherit their Input Ports' strictest
    // classification and mask policy as a strict floor; chained Output Ports
    // inherit transitively (topological convergence).
    const cachedTables = (await this.tables()).tables;
    const effectiveDerived = new Map<string, Map<string, Classification>>(
      [...derived.entries()].map(([k, v]) => [k, new Map(v)]),
    );
    const effectiveNotes = [...notes];
    const resolvedPorts = new Map<string, ColumnMask[]>();
    const remaining = [...datasets];
    for (let pass = 0; pass < datasets.length && remaining.length; pass++) {
      const unresolved = new Set(remaining.map((p) => p.backingAssetId));
      const ready = remaining.filter((p) =>
        p.inputs.every((inp) => !unresolved.has(inp)),
      );
      const batch = ready.length ? ready : remaining;
      const index = floorIndex(effectiveDerived, effectiveNotes, cachedTables);
      for (const port of batch) {
        const floors = columnFloors(
          parseDatasetColumns(port.columns),
          index(port.inputs),
        );
        const portMasks: ColumnMask[] = [];
        const portDerived = new Map<string, Classification>();
        for (const [column, { floor, policy: floorPolicy }] of floors) {
          const note = noteOf.get(`${port.backingAssetId}\u0000${column}`);
          const effectiveClass =
            note?.classification &&
            (!floor ||
              effectiveColumnPolicy({
                access: null,
                maskKind: null,
                classification: note.classification,
              }).action !== 'clear')
              ? note.classification
              : floor;
          if (effectiveClass) {
            portDerived.set(column, effectiveClass as Classification);
          }
          const policy = datasetColumnPolicy({
            floor,
            floorPolicy,
            access: note?.access,
            maskKind: note?.maskKind,
            classification: note?.classification,
          });
          if (policy.action !== 'clear') {
            effectiveNotes.push({
              assetId: port.backingAssetId,
              columnName: column,
              access: policy.action,
              maskKind: policy.mask ?? null,
              classification: effectiveClass ?? null,
            });
          }
          const mask = toColumnMask(column, policy);
          if (mask) portMasks.push(mask);
        }
        effectiveDerived.set(port.backingAssetId, portDerived);
        resolvedPorts.set(port.backingAssetId, portMasks);
      }
      for (const done of batch) {
        const idx = remaining.indexOf(done);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }
    for (const [assetId, masks] of resolvedPorts) {
      for (const mask of masks) add(assetId, mask);
    }
    return out;
  }

  /**
   * A Data Product Output Port's columns with their inherited strict floor
   * (RFC-DP-001): the strictest classification and mask policy of the Input
   * Port columns each comes from.
   */
  async datasetFloors(assetId: string): Promise<Map<string, ColumnFloor>> {
    const port = await this.prisma.dataProductOutputPort.findUnique({
      where: { backingAssetId: assetId },
      select: { inputs: true, lineageInputs: true, columns: true },
    });
    if (!port) return new Map();
    return this.floorsOf(parseDatasetColumns(port.columns), [
      ...port.inputs,
      ...(port.lineageInputs ?? []),
    ]);
  }

  /**
   * Output Ports with a published version; a draft has no table yet. Their
   * `inputs` are what their columns' floor is read from: the tables they
   * read and, for an external port, the tables upstream of it in the
   * lineage graph (their masks carry through column lineage).
   */
  private async publishedPorts() {
    const rows = await this.prisma.dataProductOutputPort.findMany({
      where: { backingAssetId: { not: null } },
      select: {
        backingAssetId: true,
        inputs: true,
        lineageInputs: true,
        columns: true,
      },
    });
    return rows.flatMap(({ backingAssetId, lineageInputs, ...row }) =>
      backingAssetId
        ? [
            {
              ...row,
              inputs: [...new Set([...row.inputs, ...(lineageInputs ?? [])])],
              backingAssetId,
            },
          ]
        : [],
    );
  }

  /** Floors for Output Port columns over these inputs (including chained ports). */
  async floorsOf(
    columns: readonly DatasetColumn[],
    inputIds: readonly string[],
  ): Promise<Map<string, ColumnFloor>> {
    const [derived, cached, allPorts] = await Promise.all([
      this.derivedClassifications(),
      this.tables(),
      this.publishedPorts(),
    ]);
    // Collect transitive input asset IDs when any input is itself an Output Port.
    const portByAsset = new Map(allPorts.map((p) => [p.backingAssetId, p]));
    const needed = new Set<string>(inputIds);
    const queue = [...inputIds];
    while (queue.length) {
      const id = queue.shift()!;
      const upstream = portByAsset.get(id);
      if (!upstream) continue;
      for (const inp of upstream.inputs) {
        if (!needed.has(inp)) {
          needed.add(inp);
          queue.push(inp);
        }
      }
    }
    const notes = await this.prisma.assetColumnAnnotation.findMany({
      where: {
        assetId: { in: [...needed] },
        OR: [
          { access: { not: null } },
          { maskKind: { not: null } },
          { classification: { not: null } },
        ],
      },
      select: {
        assetId: true,
        columnName: true,
        access: true,
        maskKind: true,
        classification: true,
      },
    });
    const effectiveDerived = new Map<string, Map<string, Classification>>(
      [...derived.entries()].map(([k, v]) => [k, new Map(v)]),
    );
    const effectiveNotes = [...notes];
    const upstreamPorts = [...needed]
      .map((id) => portByAsset.get(id))
      .filter((p): p is (typeof allPorts)[number] => Boolean(p));
    if (upstreamPorts.length) {
      const noteOf = new Map(
        notes.map((n) => [`${n.assetId}\u0000${n.columnName}`, n] as const),
      );
      const remaining = [...upstreamPorts];
      for (
        let pass = 0;
        pass < upstreamPorts.length && remaining.length;
        pass++
      ) {
        const unresolved = new Set(remaining.map((p) => p.backingAssetId));
        const ready = remaining.filter((p) =>
          p.inputs.every((inp) => !unresolved.has(inp)),
        );
        const batch = ready.length ? ready : remaining;
        const index = floorIndex(
          effectiveDerived,
          effectiveNotes,
          cached.tables,
        );
        for (const port of batch) {
          const floors = columnFloors(
            parseDatasetColumns(port.columns),
            index(port.inputs),
          );
          const portDerived = new Map<string, Classification>();
          for (const [col, { floor, policy: floorPolicy }] of floors) {
            const note = noteOf.get(`${port.backingAssetId}\u0000${col}`);
            const policy = datasetColumnPolicy({
              floor,
              floorPolicy,
              access: note?.access,
              maskKind: note?.maskKind,
              classification: note?.classification,
            });
            if (floor) portDerived.set(col, floor);
            if (note?.classification) {
              portDerived.set(col, note.classification as Classification);
            }
            if (policy.action !== 'clear') {
              effectiveNotes.push({
                assetId: port.backingAssetId,
                columnName: col,
                access: policy.action,
                maskKind: policy.mask ?? null,
                classification: note?.classification ?? floor ?? null,
              });
            }
          }
          effectiveDerived.set(port.backingAssetId, portDerived);
        }
        for (const done of batch) {
          const idx = remaining.indexOf(done);
          if (idx >= 0) remaining.splice(idx, 1);
        }
      }
    }
    return columnFloors(
      columns,
      floorIndex(effectiveDerived, effectiveNotes, cached.tables)(inputIds),
    );
  }

  /**
   * Each column's effective classification on these tables (a steward's, else derived).
   * `asScanned`: what a workflow's run that was just scanned holds, without
   * what the result it replaces was published as.
   */
  async classificationsOf(
    assetIds: readonly string[],
    asScanned = false,
  ): Promise<Map<string, Map<string, Classification>>> {
    const [derived, notes] = await Promise.all([
      this.derivedClassifications(asScanned),
      this.prisma.assetColumnAnnotation.findMany({
        where: {
          assetId: { in: [...assetIds] },
          classification: { not: null },
        },
        select: { assetId: true, columnName: true, classification: true },
      }),
    ]);
    const out = new Map<string, Map<string, Classification>>();
    for (const assetId of assetIds) {
      const map = new Map<string, Classification>(derived.get(assetId) ?? []);
      out.set(assetId, map);
    }
    for (const note of notes) {
      if (!note.classification) continue;
      out
        .get(note.assetId)
        ?.set(note.columnName, note.classification as Classification);
    }
    return out;
  }

  /**
   * What open findings classify, per table column (GOV §5.1): personal data,
   * secrets, and what custom detectors with a column level found, in a
   * column or about the whole table (`protectedColumns`);
   * and what a notebook declares its SQL tables' columns hold (QC §5.8).
   */
  private async derivedClassifications(
    asScanned = false,
  ): Promise<Map<string, Map<string, Classification>>> {
    const key = this.schema() ?? '';
    const { at: listedAt, tables, published } = await this.tables();
    const hit = this.classified.get(key);
    // Not with a newer table list: a finding about a whole table has to
    // cover the columns that list adds.
    if (
      !asScanned &&
      hit &&
      hit.listedAt === listedAt &&
      Date.now() - hit.at < CACHE_MS
    ) {
      return hit.byAsset;
    }
    const rows = await this.prisma.$queryRaw<
      (FindingLevelFields & {
        asset_id: string;
        detector_type: string;
        finding_type: string;
      })[]
    >`
      SELECT ${FINDING_LEVEL_FIELDS},
             f.asset_id,
             f.detector_type::text AS detector_type,
             f.finding_type
        FROM findings f
        LEFT JOIN custom_detectors d ON d.id = f.custom_detector_id
        ${FINDING_COLUMNS_JOIN}
       WHERE f.status = 'OPEN'
         AND (f.detector_type::text IN ('PII', 'SECRETS')
              OR d.column_classification IS NOT NULL)
         AND (in_column.name IS NOT NULL
              OR d.column_classification IS NOT NULL)
       GROUP BY ${FINDING_LEVEL_GROUP_BY},
                f.asset_id,
                f.detector_type::text,
                f.finding_type`;
    const columnsOfTable = new Map(
      tables.map((t) => [t.assetId, t.columns.map((c) => c.name)]),
    );
    const groups = new Map<string, Map<string, ColumnFindingGroup[]>>();
    for (const row of rows) {
      const columns =
        groups.get(row.asset_id) ?? new Map<string, ColumnFindingGroup[]>();
      for (const name of protectedColumns(
        detectedColumn(row),
        columnsOfTable.get(row.asset_id) ?? [],
      )) {
        const list = columns.get(name) ?? [];
        list.push({
          detectorType: row.detector_type,
          findingType: row.finding_type,
          count: 1,
          maxSeverity: 'INFO',
          detectorLevel: row.detector_level,
        });
        columns.set(name, list);
      }
      groups.set(row.asset_id, columns);
    }
    const byAsset = new Map<string, Map<string, Classification>>();
    const put = (assetId: string, column: string, value: string | null) => {
      const map = byAsset.get(assetId) ?? new Map<string, Classification>();
      const stricter = stricterClassification(map.get(column), value);
      if (!stricter) return;
      map.set(column, stricter);
      byAsset.set(assetId, map);
    };
    for (const [assetId, columns] of groups) {
      for (const [column, list] of columns) {
        put(assetId, column, deriveClassification(list));
      }
    }
    // A custom source's SQL tables (QC §5.8): their rows are read by queries,
    // never scanned, so no finding classifies them; what the notebook's
    // tables() declares a column holds does instead, as a floor findings
    // can only raise.
    const declared = await this.prisma.asset.findMany({
      where: {
        // Indexed columns narrow it to custom sources' tables before the
        // metadata is read (assets_source_type_idx, assets_asset_type_idx).
        sourceType: 'CUSTOM',
        assetType: 'table',
        metadata: { path: ['query'], equals: 'scan' },
        status: { not: 'DELETED' },
      },
      select: { id: true, metadata: true },
    });
    for (const asset of declared) {
      const metadata = (asset.metadata ?? {}) as Record<string, unknown>;
      const columns = Array.isArray(metadata.columns) ? metadata.columns : [];
      for (const column of columns) {
        if (!column || typeof column !== 'object') continue;
        const { name, classification } = column as Record<string, unknown>;
        if (typeof name !== 'string' || typeof classification !== 'string') {
          continue;
        }
        put(asset.id, name, classification);
      }
    }
    if (asScanned) return byAsset;
    // A workflow's published result while a newer one is checked or was
    // refused: the findings may be the newer file's, so what this one was
    // classified as when it was published stays (docs/prd/WF-workflows.md).
    for (const table of tables) {
      const run = published.get(table.sourceId);
      if (!run?.scannedAgain) continue;
      for (const [column, value] of Object.entries(
        (table.location?.kind === 'result'
          ? [...run.outputs.values()].find(
              (file) =>
                table.location?.kind === 'result' &&
                file.key === table.location.key,
            )?.classes
          : undefined) ?? {},
      )) {
        put(table.assetId, column, value);
      }
    }
    this.classified.set(key, { at: Date.now(), listedAt, byAsset });
    return byAsset;
  }

  /**
   * Tables holding personal data, secrets, or what a custom detector calls
   * personal, sensitive or secret, that no mask can cover, so only someone
   * who reads the table in clear may query it:
   * - a file with a finding without a column, or naming one the table does
   *   not have (a title line read as the header). A database's columns are
   *   its own, so only files, whose header a scan has to work out;
   * - a store of documents or nodes (`readsRecords`) with a finding without a
   *   field: scans before QC6 recorded none, and masks went by nothing. A
   *   finding naming a field the table does not list needs no lock: SQL never
   *   shows a field no scan recorded (`knownColumns`);
   * - any table judged as a whole (`protectedColumns`) whose columns no scan
   *   recorded. With columns, all or the listed ones are masked instead.
   */
  private async unmatchedSensitive(
    cached: Pick<CachedTables, 'at' | 'tables' | 'sources'>,
  ): Promise<Set<string>> {
    const key = this.schema() ?? '';
    const hit = this.unmatched.get(key);
    // Not with a newer table list: a table whose columns were just recorded
    // (or lost) changes whether masks can cover it.
    if (hit && hit.listedAt === cached.at && Date.now() - hit.at < CACHE_MS) {
      return hit.assetIds;
    }
    const isFile = (t: CachedTables['tables'][number]) =>
      t.location?.kind === 'file' || t.location?.kind === 'result';
    const recordSources = new Set(
      cached.sources.filter((s) => readsRecords(s.type)).map((s) => s.id),
    );
    const isRecords = (t: CachedTables['tables'][number]) =>
      recordSources.has(t.sourceId);
    const checked = new Map(
      cached.tables
        .filter((t) => isFile(t) || isRecords(t) || !t.columns.length)
        .map((t) => [
          t.assetId,
          {
            file: isFile(t),
            records: isRecords(t),
            names: t.columns.map((c) => c.name),
            known: new Set(t.columns.map((c) => c.name.toLowerCase())),
          },
        ]),
    );
    const assetIds = new Set<string>();
    if (checked.size) {
      const rows = await this.prisma.$queryRaw<
        (FindingLevelFields & { asset_id: string })[]
      >`
        SELECT ${FINDING_LEVEL_FIELDS}, f.asset_id
          FROM findings f
          LEFT JOIN custom_detectors d ON d.id = f.custom_detector_id
          ${FINDING_COLUMNS_JOIN}
         WHERE f.status = 'OPEN'
           AND (f.detector_type::text IN ('PII', 'SECRETS')
                OR d.column_classification IN ('personal', 'sensitive', 'secret'))
           AND f.asset_id = ANY(${[...checked.keys()]})
         GROUP BY ${FINDING_LEVEL_GROUP_BY}, f.asset_id`;
      for (const row of rows) {
        const table = checked.get(row.asset_id);
        if (!table) continue;
        const found = detectedColumn(row);
        const covered = row.column
          ? table.known.has(row.column.toLowerCase())
          : protectedColumns(found, table.names).length > 0;
        const aboutTable =
          !row.column &&
          found.detectorSchema &&
          judgesWholeTable(found.detectorSchema);
        const noField = table.records && !row.column;
        if (!covered && (table.file || noField || aboutTable)) {
          assetIds.add(row.asset_id);
        }
      }
    }
    this.unmatched.set(key, { at: Date.now(), listedAt: cached.at, assetIds });
    return assetIds;
  }

  /**
   * What a principal may query, as they see it. Without one, the request's
   * person (through their SQL connection's scope, if any); with one — a
   * shared dataset's owning group — exactly that principal's rights.
   */
  async catalog(principal?: DataPrincipal): Promise<QueryCatalog> {
    const p = principal ?? (await this.requestPrincipal());
    const cached = await this.tables();
    const [settings, scope, clear, masks, rows, governed] = await Promise.all([
      this.settings(),
      this.scope(p, cached),
      this.clearScope(p),
      this.columnMasks(),
      this.rowFilters(p),
      // Owners and stewards also read restricted columns (DQ §5.8), but a
      // Data Product's owning group never does: its readers would see them.
      p.readsRestricted === false
        ? Promise.resolve({ assetIds: [], sourceIds: [] })
        : governedDataScope(this.prisma, p.person),
    ]);
    const unmatched = await this.unmatchedSensitive(cached);
    const closedResults = await this.closedResults(cached, masks);
    const governs = (table: { sourceId: string; assetId: string }) =>
      governed.sourceIds.includes(table.sourceId) ||
      governed.assetIds.includes(table.assetId);
    const sources = new Map<string, CatalogSource>();
    for (const source of cached.sources) {
      sources.set(source.id, { ...source, tables: [] });
    }
    const connection =
      !principal && this.cls.isActive()
        ? this.cls.get<ConnectionScope | undefined>(CLS_CONNECTION_SCOPE)
        : undefined;
    const visibleTablesById = new Map<string, CatalogTable>();
    for (const table of cached.tables) {
      // Through a SQL connection only what it opens shows at all: a BI tool
      // has no use for locked tables, and blocked ones are not its business.
      if (connection && !connectionAllows(connection, table)) continue;
      const granted = mayQuery(scope, table);
      if (!granted && (connection || !scope.seeLocked)) continue;
      const inClear = readsInClear(clear, table);
      const unmaskable = !inClear && unmatched.has(table.assetId);
      const closed = closedResults.has(table.sourceId);
      // R4: say why a visible table cannot be queried — unreadable by the
      // engine, locked for lack of a grant, or impossible to mask.
      const reason = table.queryable
        ? granted
          ? unmaskable
            ? UNMASKABLE_REASON
            : closed
              ? STRICTER_REASON
              : undefined
          : LOCKED_REASON
        : table.reason;
      // Through a SQL connection only what can be queried is listed.
      if (connection && (unmaskable || closed)) continue;
      // DQ §5.8: hidden columns leave the list, masked ones say so; the
      // job gets the same masks, so what the list shows is what runs.
      const tableMasks = masks.get(table.assetId) ?? [];
      const governsTable = inClear && governs(table);
      const seen = columnsAsSeen(
        table.columns,
        tableMasks,
        inClear,
        governsTable,
      );
      const applied = jobMasks(tableMasks, inClear, governsTable);
      const hasRowFilter = rows.has(table.assetId);
      const { rowCount: rawRowCount, ...tableBase } = table;
      const entry: CatalogTable = {
        ...tableBase,
        columns: seen.columns,
        canQuery: table.queryable && granted && !unmaskable && !closed,
        // Never leak unfiltered total row counts when a row filter applies to this caller.
        ...(!hasRowFilter && rawRowCount !== undefined
          ? { rowCount: rawRowCount }
          : {}),
        ...(reason ? { reason } : {}),
        ...(seen.hidden ? { hiddenColumns: seen.hidden } : {}),
        ...(applied.length ? { masks: applied } : {}),
        ...(hasRowFilter ? { rowFilter: rows.get(table.assetId) } : {}),
      };
      sources.get(table.sourceId)?.tables.push(entry);
      visibleTablesById.set(entry.assetId, entry);
    }
    const relations = filterRelationsForCatalog(
      cached.relations ?? [],
      visibleTablesById,
    );
    return {
      canQueryAll: scope.all,
      limits: {
        maxRows: settings.maxRows,
        timeoutSeconds: settings.timeoutSeconds,
        exportMaxRows: settings.exportMaxRows,
      },
      sources: [...sources.values()].filter((source) => source.tables.length),
      relations,
    };
  }

  /** The sources of the workflow results that stricter rules closed. */
  private async closedResults(
    cached: Pick<CachedTables, 'published'>,
    masks: ReadonlyMap<string, readonly ColumnMask[]>,
  ): Promise<ReadonlySet<string>> {
    const closed = new Set<string>();
    if (!cached.published.size) return closed;
    const rows = await this.rowRules();
    for (const [sourceId, run] of cached.published) {
      if (stricterNow(run.rules, { masks, rows })) closed.add(sourceId);
    }
    return closed;
  }

  /** asset id → what identifies its row filtering, for tables that have any. */
  private async rowRules(): Promise<Map<string, string>> {
    const policies = await this.prisma.assetRowPolicy.findMany({
      select: {
        assetId: true,
        rules: { select: { principalRef: true, conditions: true } },
      },
    });
    return new Map(policies.map((p) => [p.assetId, rowRulesHash(p.rules)]));
  }

  /**
   * The rules on these tables now, and on the tables they are made from
   * (a Data Product's inputs, what another workflow read): what a workflow
   * run records for the results it builds.
   */
  async rulesOn(assetIds: readonly string[]): Promise<ReadRules[]> {
    const [masks, rows, ports, cached] = await Promise.all([
      this.columnMasks(),
      this.rowRules(),
      this.publishedPorts(),
      this.tables(),
    ]);
    const tableOf = new Map(cached.tables.map((t) => [t.assetId, t]));
    const inputsOf = new Map(ports.map((p) => [p.backingAssetId, p.inputs]));
    const out = new Map<string, ReadRules>();
    const queue = [...assetIds];
    while (queue.length) {
      const assetId = queue.shift()!;
      if (out.has(assetId)) continue;
      const table = tableOf.get(assetId);
      out.set(assetId, {
        assetId,
        columns: (table?.columns ?? []).map((column) => column.name),
        masks: masks.get(assetId) ?? [],
        rows: rows.get(assetId) ?? '',
      });
      queue.push(...(inputsOf.get(assetId) ?? []));
      // As they were when that workflow ran, not as they are now: its
      // result holds what those rules let through.
      for (const rule of cached.published.get(table?.sourceId ?? '')?.rules ??
        []) {
        if (!out.has(rule.assetId)) out.set(rule.assetId, rule);
      }
    }
    return [...out.values()];
  }

  /**
   * The catalog as a person's browser gets it: the columns already say what
   * is masked and hidden ones are counted, so the job's mask list (which
   * names hidden columns) stays on the server, and row filters are told
   * without the hidden columns they test.
   */
  async publicCatalog(): Promise<QueryCatalog> {
    const catalog = await this.catalog();
    const meaning = await this.meaningOf(catalog);
    return {
      ...catalog,
      sources: catalog.sources.map((source) => ({
        ...source,
        tables: source.tables.map(({ masks, ...table }) => {
          const terms = meaning.tables.get(table.assetId);
          const ofColumns = meaning.columns.get(table.assetId);
          return {
            ...table,
            ...(terms ? { terms } : {}),
            ...(ofColumns
              ? {
                  columns: table.columns.map((column) => {
                    const term = ofColumns.get(column.name);
                    return term ? { ...column, term } : column;
                  }),
                }
              : {}),
            ...(table.rowFilter
              ? { rowFilter: rowFilterAsSeen(table.rowFilter, masks) }
              : {}),
          };
        }),
      })),
    };
  }

  /** The glossary terms of the listed tables and columns. */
  private async meaningOf(catalog: QueryCatalog): Promise<{
    tables: Map<string, TermRef[]>;
    columns: Map<string, Map<string, TermRef>>;
  }> {
    const { allow } = await this.policy.check(
      this.actors.current(),
      'glossary.view',
    );
    if (!allow) return { tables: new Map(), columns: new Map() };
    const ids = catalog.sources.flatMap((source) =>
      source.tables.map((table) => table.assetId),
    );
    const [tables, columns] = await Promise.all([
      termsOfAssets(this.prisma, ids),
      termsOfColumns(this.prisma, ids),
    ]);
    return { tables, columns };
  }

  /** Tables of retired Data Products: still listed, never read. */
  private async retiredPortAssets(): Promise<Set<string>> {
    const rows = await this.prisma.dataProductOutputPort.findMany({
      where: {
        backingAssetId: { not: null },
        dataProduct: { lifecycleStatus: 'retired' },
      },
      select: { backingAssetId: true },
    });
    return new Set(rows.flatMap((row) => row.backingAssetId ?? []));
  }

  /** Every table-shaped asset of the workspace, named for SQL. */
  async tables(): Promise<CachedTables> {
    const key = this.schema() ?? '';
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit;

    const sourceRows = await this.prisma.source.findMany({
      select: { id: true, name: true, type: true, sqlName: true },
      orderBy: { name: 'asc' },
    });
    await this.assignSourceNames(sourceRows);

    const assets = await this.prisma.asset.findMany({
      where: {
        sourceId: { in: sourceRows.map((source) => source.id) },
        assetType: { in: [...TABLE_SHAPED_ASSET_KINDS, 'file'] },
        status: { not: 'DELETED' },
        // Kept for its findings after a full scan under the current settings
        // did not find it (the source's type, server, database or scope
        // changed), so those settings cannot reach it. Listed, it named a
        // table nobody can read and, as a second database, renamed the tables
        // that can be read. A scan that finds it again clears the mark.
        absentUnderScope: null,
      },
      select: {
        id: true,
        name: true,
        sourceId: true,
        assetType: true,
        metadata: true,
      },
    });

    const typeOf = new Map(sourceRows.map((s) => [s.id, String(s.type)]));
    const bySource = new Map<string, typeof assets>();
    for (const asset of assets) {
      const type = typeOf.get(asset.sourceId) ?? '';
      const metadata = (asset.metadata ?? {}) as Record<string, unknown>;
      if (!isTableShaped(type, asset.assetType, metadata, asset.name)) continue;
      const list = bySource.get(asset.sourceId) ?? [];
      list.push(asset);
      bySource.set(asset.sourceId, list);
    }

    const retired = sourceRows.some((s) => s.type === DATA_PRODUCT_SOURCE_TYPE)
      ? await this.retiredPortAssets()
      : new Set<string>();

    const published = sourceRows.some((s) => s.type === WORKFLOW_SOURCE_TYPE)
      ? await publishedRuns(this.prisma)
      : new Map<string, PublishedRun>();

    const tables: Omit<CatalogTable, 'canQuery'>[] = [];
    for (const source of sourceRows) {
      const list = bySource.get(source.id) ?? [];
      if (!list.length) continue;
      const type = String(source.type);
      // Catalog-per-database sources: PostgreSQL's databases, Databricks'
      // catalogs, an ODBC driver's catalogs. More than one and the database
      // joins the schema name.
      const fileOf = (asset: { metadata: unknown }) =>
        published
          .get(source.id)
          ?.outputs.get(
            String(
              (asset.metadata as Record<string, unknown> | null)?.object_key,
            ),
          );
      const databases = new Set(
        list
          .map((a) => (a.metadata as Record<string, unknown> | null)?.database)
          .filter((d): d is string => typeof d === 'string'),
      );
      const addressed = list.map((asset) => ({
        asset,
        address: {
          ...tableAddress(
            type,
            asset.assetType,
            asset.name,
            (asset.metadata ?? {}) as Record<string, unknown>,
            joinsDatabasesInSchema(type) && databases.size > 1,
          ),
          ...(retired.has(asset.id)
            ? { location: null, reason: 'This Data Product is retired.' }
            : {}),
          ...(fileOf(asset)
            ? {
                location: {
                  kind: 'result' as const,
                  key: fileOf(asset)!.key,
                },
                reason: undefined,
              }
            : {}),
        },
      }));
      const names = assignTableNames(
        addressed.map(({ asset, address }) => ({
          id: asset.id,
          schema: address.schema,
          table: address.table,
        })),
      );
      const sourceQueryable = QUERYABLE_SOURCE_TYPES.has(type);
      for (const { asset, address } of addressed) {
        const name = names.get(asset.id)!;
        const metadata = (asset.metadata ?? {}) as Record<string, unknown>;
        const queryable = sourceQueryable && address.location !== null;
        // The published file's shape: a scan may already have seen the next.
        const file = fileOf(asset);
        const rowCount = file?.rowCount ?? rowCountOf(metadata);
        tables.push({
          assetId: asset.id,
          sourceId: source.id,
          name: asset.name,
          schema: name.schema,
          table: name.table,
          sqlName: `${source.sqlName}.${name.schema}.${name.table}`,
          columns: columnsOf(file ? { columns: file.columns } : metadata),
          queryable,
          ...(rowCount !== undefined ? { rowCount } : {}),
          ...(queryable
            ? {}
            : {
                reason: sourceQueryable
                  ? address.reason
                  : 'Sources of this type cannot be queried with SQL yet.',
              }),
          location: address.location,
        });
      }
    }
    tables.sort((a, b) => a.sqlName.localeCompare(b.sqlName));

    const assetIds = tables.map((t) => t.assetId);
    const relations = await this.loadForeignKeyRelations(assetIds);

    const entry: CachedTables = {
      at: Date.now(),
      sources: sourceRows.map((source) => ({
        id: source.id,
        name: source.name,
        type: String(source.type),
        sqlName: source.sqlName!,
        queryable: QUERYABLE_SOURCE_TYPES.has(String(source.type)),
      })),
      tables,
      relations,
      published,
    };
    this.cache.set(key, entry);
    return entry;
  }

  private async loadForeignKeyRelations(
    assetIds: readonly string[],
  ): Promise<CatalogRelation[]> {
    if (!assetIds.length || !this.prisma.edge?.findMany) return [];
    const edges = await this.prisma.edge.findMany({
      where: {
        relationType: 'FOREIGN_KEY',
        fromType: 'asset',
        toType: 'asset',
        fromId: { in: [...assetIds] },
        toId: { in: [...assetIds] },
      },
      select: {
        fromId: true,
        toId: true,
        metadata: true,
        evidence: true,
        fieldMappings: true,
      },
    });
    const out: CatalogRelation[] = [];
    for (const edge of edges) {
      out.push(...parseForeignKeyEdge(edge));
    }
    return out;
  }

  /** Give every source a SQL name the first time it is needed, and keep it. */
  private async assignSourceNames(
    sources: { id: string; name: string; sqlName: string | null }[],
  ): Promise<void> {
    const taken = new Set(
      sources.map((s) => s.sqlName).filter((n): n is string => Boolean(n)),
    );
    for (const source of sources) {
      if (source.sqlName) continue;
      const sqlName = uniqueSourceSqlName(source.name, taken);
      try {
        await this.prisma.source.update({
          where: { id: source.id },
          data: { sqlName },
        });
        source.sqlName = sqlName;
        taken.add(sqlName);
      } catch (error) {
        // Another request named it at the same moment: read what it chose.
        const row = await this.prisma.source.findUnique({
          where: { id: source.id },
          select: { sqlName: true },
        });
        if (!row?.sqlName) throw error;
        this.logger.debug(`Source ${source.id} was named concurrently`);
        source.sqlName = row.sqlName;
        taken.add(row.sqlName);
      }
    }
  }
}

const VALID_CARDINALITIES = new Set(['1-1', '1-N', 'N-1', 'N-N'] as const);

function parseCardinality(
  value: unknown,
): CatalogRelation['cardinality'] | undefined {
  return typeof value === 'string' &&
    VALID_CARDINALITIES.has(value as '1-1' | '1-N' | 'N-1' | 'N-N')
    ? (value as CatalogRelation['cardinality'])
    : undefined;
}

function rowCountOf(metadata: Record<string, unknown>): number | undefined {
  const raw = metadata.row_count ?? metadata.rowCount;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.trunc(raw);
  }
  return undefined;
}

function columnsOf(metadata: Record<string, unknown>): MaskedColumn[] {
  const columns = metadata.columns;
  if (!Array.isArray(columns)) return [];
  const pkSet = new Set<string>();
  const addPk = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) {
      pkSet.add(value.trim().toLowerCase());
    }
  };
  if (Array.isArray(metadata.primary_keys)) {
    for (const pk of metadata.primary_keys) addPk(pk);
  }
  if (Array.isArray(metadata.primary_key)) {
    for (const pk of metadata.primary_key) addPk(pk);
  } else {
    addPk(metadata.primary_key);
  }

  const out: MaskedColumn[] = [];
  for (const column of columns) {
    if (typeof column === 'string') {
      const isPrimaryKey = pkSet.has(column.toLowerCase());
      out.push({
        name: column,
        type: '',
        ...(isPrimaryKey ? { isPrimaryKey: true } : {}),
      });
    } else if (column && typeof column === 'object') {
      const rec = column as Record<string, unknown>;
      const { name, type } = rec;
      if (typeof name === 'string' && name) {
        const isPrimaryKey =
          pkSet.has(name.toLowerCase()) ||
          rec.is_primary_key === true ||
          rec.isPrimaryKey === true ||
          rec.pk === true;
        const nullable =
          typeof rec.nullable === 'boolean'
            ? rec.nullable
            : typeof rec.is_nullable === 'boolean'
              ? rec.is_nullable
              : undefined;
        out.push({
          name,
          type: typeof type === 'string' ? type : '',
          ...(isPrimaryKey ? { isPrimaryKey: true } : {}),
          ...(nullable !== undefined ? { nullable } : {}),
        });
      }
    }
  }
  return out;
}

function parseColumnFkEntry(
  fromAssetId: string,
  toAssetId: string,
  entry: unknown,
): CatalogRelation | null {
  if (!entry || typeof entry !== 'object') return null;
  const rec = entry as Record<string, unknown>;
  const fromColumn =
    typeof rec.fromColumn === 'string'
      ? rec.fromColumn.trim()
      : typeof rec.from_column === 'string'
        ? rec.from_column.trim()
        : '';
  const toColumn =
    typeof rec.toColumn === 'string'
      ? rec.toColumn.trim()
      : typeof rec.to_column === 'string'
        ? rec.to_column.trim()
        : '';
  if (!fromColumn || !toColumn) return null;
  const rawConstraint =
    typeof rec.constraintName === 'string'
      ? rec.constraintName.trim()
      : typeof rec.constraint_name === 'string'
        ? rec.constraint_name.trim()
        : '';
  const cardinality = parseCardinality(rec.cardinality) ?? 'N-1';
  return {
    fromAssetId,
    fromColumn,
    toAssetId,
    toColumn,
    ...(rawConstraint ? { constraintName: rawConstraint } : {}),
    cardinality,
  };
}

function parseForeignKeyEdge(edge: {
  fromId: string;
  toId: string;
  metadata: unknown;
  evidence?: unknown;
  fieldMappings: unknown;
}): CatalogRelation[] {
  const meta =
    edge.metadata && typeof edge.metadata === 'object'
      ? (edge.metadata as Record<string, unknown>)
      : null;
  const ev =
    edge.evidence && typeof edge.evidence === 'object'
      ? (edge.evidence as Record<string, unknown>)
      : null;
  const rawLists: unknown[] = [];
  if (ev && Array.isArray(ev.foreign_keys)) rawLists.push(ev.foreign_keys);
  if (ev && Array.isArray(ev.columns)) rawLists.push(ev.columns);
  if (meta && Array.isArray(meta.foreign_keys))
    rawLists.push(meta.foreign_keys);
  if (meta && Array.isArray(meta.columns)) rawLists.push(meta.columns);
  if (Array.isArray(edge.fieldMappings)) rawLists.push(edge.fieldMappings);

  const detailed: CatalogRelation[] = [];
  for (const list of rawLists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const parsed = parseColumnFkEntry(edge.fromId, edge.toId, item);
      if (parsed) detailed.push(parsed);
    }
  }
  if (detailed.length > 0) return detailed;

  // Legacy table-level FOREIGN_KEY edge (no column pairs scanned yet):
  // omit constraintName so hidden column names cannot leak through constraint names.
  return [
    {
      fromAssetId: edge.fromId,
      toAssetId: edge.toId,
      cardinality:
        parseCardinality(ev?.cardinality) ??
        parseCardinality(meta?.cardinality) ??
        'N-1',
    },
  ];
}

/**
 * Governance fail-closed filter on FK relations:
 * - Both endpoint tables must be visible to the caller (respects connection scope and seeLocked).
 * - When column-level, BOTH endpoint columns must exist in the caller's post-mask visible
 *   columns (hidden/restricted columns drop the relation completely, including constraintName).
 * - Table-level edges never carry constraintName.
 */
function filterRelationsForCatalog(
  relations: readonly CatalogRelation[],
  visibleTablesById: ReadonlyMap<string, CatalogTable>,
): CatalogRelation[] {
  const colSets = new Map<string, Set<string>>();
  const colsOf = (table: CatalogTable): Set<string> => {
    let set = colSets.get(table.assetId);
    if (!set) {
      set = new Set(table.columns.map((c) => c.name.toLowerCase()));
      colSets.set(table.assetId, set);
    }
    return set;
  };

  const seen = new Set<string>();
  const out: CatalogRelation[] = [];
  for (const rel of relations) {
    const fromTable = visibleTablesById.get(rel.fromAssetId);
    const toTable = visibleTablesById.get(rel.toAssetId);
    if (!fromTable || !toTable) continue;

    const hasFrom = Boolean(rel.fromColumn);
    const hasTo = Boolean(rel.toColumn);
    if (hasFrom !== hasTo) continue;

    if (hasFrom && hasTo) {
      if (
        !colsOf(fromTable).has(rel.fromColumn!.toLowerCase()) ||
        !colsOf(toTable).has(rel.toColumn!.toLowerCase())
      ) {
        continue;
      }
    }

    const clean: CatalogRelation =
      hasFrom && hasTo
        ? {
            fromAssetId: rel.fromAssetId,
            fromColumn: rel.fromColumn,
            toAssetId: rel.toAssetId,
            toColumn: rel.toColumn,
            ...(rel.constraintName
              ? { constraintName: rel.constraintName }
              : {}),
            ...(rel.cardinality ? { cardinality: rel.cardinality } : {}),
          }
        : {
            fromAssetId: rel.fromAssetId,
            toAssetId: rel.toAssetId,
            ...(rel.cardinality ? { cardinality: rel.cardinality } : {}),
          };

    const key = [
      clean.fromAssetId,
      clean.fromColumn?.toLowerCase() ?? '',
      clean.toAssetId,
      clean.toColumn?.toLowerCase() ?? '',
      clean.constraintName ?? '',
    ].join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * How a dataset's inputs are looked up for its floor (§5.12): each column's
 * effective classification (a steward's, else what findings derive), the
 * policies stewards set, and which columns each input has. Column names
 * are matched without case: lineage lowercases them, scans keep theirs.
 */
function floorIndex(
  derived: Map<string, Map<string, Classification>>,
  notes: readonly {
    assetId: string;
    columnName: string;
    classification: string | null;
    access?: string | null;
    maskKind?: string | null;
  }[],
  tables: readonly { assetId: string; columns: { name: string }[] }[],
) {
  const key = (assetId: string, column: string) =>
    `${assetId}\u0000${column.toLowerCase()}`;
  const classOf = new Map<string, string>();
  const policyOf = new Map<string, ColumnPolicy>();
  const columnsOf = new Map<string, Set<string>>();
  const add = (assetId: string, column: string) => {
    const set = columnsOf.get(assetId) ?? new Set<string>();
    set.add(column.toLowerCase());
    columnsOf.set(assetId, set);
  };
  for (const table of tables) {
    for (const column of table.columns) add(table.assetId, column.name);
  }
  for (const [assetId, columns] of derived) {
    for (const [column, value] of columns) {
      add(assetId, column);
      if (!classOf.has(key(assetId, column)))
        classOf.set(key(assetId, column), value);
    }
  }
  for (const note of notes) {
    add(note.assetId, note.columnName);
    // A steward's classification wins over what findings derive.
    if (note.classification)
      classOf.set(key(note.assetId, note.columnName), note.classification);
  }
  const classify = (assetId: string, column: string) =>
    classOf.get(key(assetId, column)) ?? null;
  // What each input shows its readers where a steward set access or a mask
  // kind: the same rule as on the input itself, so a "hash" on an e-mail
  // classified personal reaches the dataset as a hash, not as redacted.
  for (const note of notes) {
    if (note.access || note.maskKind) {
      policyOf.set(
        key(note.assetId, note.columnName),
        effectiveColumnPolicy({
          access: note.access,
          maskKind: note.maskKind,
          classification: classify(note.assetId, note.columnName),
        }),
      );
    }
  }
  return (assetIds: readonly string[]): FloorInputs => {
    let strictest: Classification | null = null;
    let strictestPolicy: ColumnPolicy | null = null;
    for (const assetId of assetIds) {
      for (const column of columnsOf.get(assetId) ?? []) {
        strictest = stricterClassification(
          strictest,
          classify(assetId, column),
        );
        const own = policyOf.get(key(assetId, column));
        if (own)
          strictestPolicy = strictestPolicy
            ? stricterPolicy(strictestPolicy, own)
            : own;
      }
    }
    return {
      classify,
      strictest,
      policyOf: (assetId, column) => policyOf.get(key(assetId, column)) ?? null,
      strictestPolicy,
      // An input whose columns are not known (not scanned yet) cannot say.
      known: (assetId, column) =>
        columnsOf.get(assetId)?.has(column.toLowerCase()) ?? false,
    };
  };
}
