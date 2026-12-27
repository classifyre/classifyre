import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ProductMetricsProposal } from '@workspace/schemas/assistant';
import type { ColumnMask } from '../data-query/column-masks';
import {
  arrivingMasks,
  DataProductResolver,
} from '../data-query/data-product-resolver';
import { parseDatasetColumns } from '../data-query/dataset-floor';
import {
  LOCKED_REASON,
  QueryCatalogService,
  type CatalogTable,
} from '../data-query/query-catalog.service';
import {
  QueryRunService,
  type QueryRunView,
  type RunError,
} from '../data-query/query-run.service';
import type { ClsPerson } from '../identity/iam-access-policy';
import { GlossaryModelService } from '../glossary/glossary-model.service';
import { PrismaService } from '../prisma.service';
import {
  DataProductsService,
  isLive,
  isPort,
  semanticPortOf,
  type ProductRow,
} from './data-products.service';
import { firstMetrics, keyCounts, linkCounts } from './product-semantics-sql';
import {
  glossaryWords,
  holdsProblems,
  linksFromHolds,
  suggestHolds,
  type Objects,
} from './product-objects';
import {
  isTextLike,
  isTimeType,
  MAX_LINKED_TABLES,
  namedPorts,
  parseSemantics,
  portsFor,
  problemsOf,
  reachableFrom,
  readDraftSemantics,
  readinessOf,
  referenceOf,
  SemanticsError,
  sameSet,
  survives,
  unpublishedSemantics,
  USE_ROLES,
  workerModel,
  type ColumnState,
  type MetricUse,
  type PortAccess,
  type ProductSemantics,
  type SemanticMetric,
  type SemanticPort,
  type SemanticProblem,
  type UseRole,
} from './product-semantics';
import { parseGuidance } from './data-products-odps';
import type { OssieProduct } from './product-ossie';
import type { DataPrincipal } from '../data-query/data-principal';
import type {
  HeldObjectDto,
  MetricQueryDto,
  ProductMetricsDto,
  PublishSemanticsDto,
  SaveSemanticsDraftDto,
  SemanticsDraftDto,
  SemanticsSuggestionsDto,
} from './product-semantics.dto';
import {
  isAboutRights,
  newProblems,
  trialOf,
  withProposal,
} from './metrics-proposal';
import {
  nextVersion,
  parseVersionPorts,
  versionPortName,
} from './product-versions';

/** A port a question can read: of the main version, or a kept copy. */
interface TargetPort extends SemanticPort {
  assetId: string;
  sqlName: [string, string, string];
  description: string;
}

interface Target {
  version: string;
  isMain: boolean;
  semantics: ProductSemantics;
  ports: TargetPort[];
}

/** What came of trying a proposal out; nothing was saved by it. */
export interface ProposalTrial {
  /** What is wrong with it, for whoever proposed it to correct. */
  wrong: string[];
  /** What the caller may not see enough of to check. */
  open: string[];
  values: { name: string; value: string | number | null }[];
}

/** The last check of a draft, as stored with it. */
interface StoredCheck {
  id: string;
  /** The draft it looked at, and the revision of every port then. */
  draftVersion: number;
  ports: Record<string, number>;
  status: 'running' | 'passed' | 'failed';
  by: string;
  startedAt: string;
  finishedAt: string | null;
  problems: SemanticProblem[];
  tables: Record<string, { rows: number; hashSafe: boolean }>;
  links: Record<string, { rows: number; matched: number; hashSafe: boolean }>;
  metrics: Record<
    string,
    { sql: string; uses: MetricUse[]; value: string | number | null }
  >;
  /** Metrics each reading group gets no number for (older checks: absent). */
  groups?: Record<string, string[]>;
}

interface StoredDraft {
  semantics: ProductSemantics;
  check: StoredCheck | null;
}

/** A check that takes longer was lost with the process that ran it. */
const CHECK_LOST_MS = 15 * 60 * 1000;
/** What the worker answers at once. */
const METRICS_PER_RUN = 20;
const QUERIES_AT_ONCE = 3;
/** More groups than this are not told apart before publishing. */
const GROUPS_CHECKED = 30;
/** Missing words keep metrics from being published, not from being tried. */
const WORDS_ONLY = new Set([
  'label_missing',
  'description_missing',
  'object_unknown',
  'object_column_missing',
  'object_column_gone',
]);

/**
 * Metrics, keys and links of a Data Product (docs/prd/semantic_layer/01):
 * their draft, its check, what readers get, and questions about them.
 */
@Injectable()
export class ProductSemanticsService {
  private readonly logger = new Logger(ProductSemanticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly products: DataProductsService,
    private readonly catalog: QueryCatalogService,
    private readonly runs: QueryRunService,
    private readonly resolver: DataProductResolver,
    private readonly glossary: GlossaryModelService,
  ) {}

  /** The business objects these name; the glossary is only asked when some do. */
  private objectsOf(...all: ProductSemantics[]): Promise<Objects> | Objects {
    return all.some(({ tables }) => Object.values(tables).some((t) => t.holds))
      ? this.glossary.objects()
      : new Map();
  }

  // ── What readers get ────────────────────────────────────────────────────

  /** The published metrics, and which of them the caller gets a number for. */
  async metrics(
    productId: string,
    version?: string,
  ): Promise<ProductMetricsDto> {
    const row = await this.products.findProductOrThrow(productId);
    const person = this.products.optionalPerson();
    const [target, mayEdit] = await Promise.all([
      this.target(row, version),
      person ? this.products.mayEditProduct(row, person) : false,
    ]);
    const [access, objects] = await Promise.all([
      this.accessTo(target.ports),
      this.objectsOf(target.semantics),
    ]);
    return this.view(target, access, objects, mayEdit);
  }

  /** The main version's metrics of every product the caller sees that has any. */
  async allMetrics(): Promise<
    {
      product: { id: string; slug: string; name: string };
      metrics: ProductMetricsDto;
    }[]
  > {
    const rows = (await this.withSemantics()).filter(
      (row) => parseSemantics(row.semantics).metrics.length > 0,
    );
    const targets = await Promise.all(rows.map((row) => this.target(row)));
    const [access, objects] = await Promise.all([
      this.accessTo(targets.flatMap(({ ports }) => ports)),
      this.objectsOf(...targets.map(({ semantics }) => semantics)),
    ]);
    return rows.map((row, at) => ({
      product: { id: row.id, slug: row.slug, name: row.name },
      metrics: this.view(targets[at], access, objects, false),
    }));
  }

  /**
   * The published metrics as a file writes them, with what this person may
   * see named in it. Whoever may edit the metrics sees all of them.
   */
  async forExport(
    productId: string,
    version?: string,
  ): Promise<{ product: OssieProduct; seesAll: boolean }> {
    const row = await this.products.findProductOrThrow(productId);
    const [exported] = await this.exportable([row], version);
    return exported;
  }

  /**
   * The same of the main version of every product the caller sees that has
   * metrics, or of the one with this slug.
   */
  async allForExport(
    slug?: string,
  ): Promise<{ id: string; product: OssieProduct }[]> {
    const rows = (await this.withSemantics(slug)).filter(
      (row) => parseSemantics(row.semantics).metrics.length > 0,
    );
    const exported = await this.exportable(rows);
    return exported.map(({ product }, at) => ({ id: rows[at].id, product }));
  }

  private async exportable(
    rows: Awaited<ReturnType<DataProductsService['findProductOrThrow']>>[],
    version?: string,
  ): Promise<{ product: OssieProduct; seesAll: boolean }[]> {
    const person = this.products.optionalPerson();
    const [targets, mayEdit] = await Promise.all([
      Promise.all(rows.map((row) => this.target(row, version))),
      Promise.all(
        rows.map(
          async (row) =>
            person !== undefined &&
            (await this.products.mayEditProduct(row, person)),
        ),
      ),
    ]);
    const semantics = targets.map((target) => target.semantics);
    const [access, objects, termKeys] = await Promise.all([
      this.accessTo(
        targets.flatMap(({ ports }, at) => (mayEdit[at] ? [] : ports)),
      ),
      this.objectsOf(...semantics),
      this.glossary.approvedKeys(
        semantics.flatMap(({ metrics }) =>
          metrics.flatMap(({ termId }) => termId ?? []),
        ),
      ),
    ]);
    return rows.map((row, at) => {
      const seesAll = mayEdit[at];
      const about = new Map(row.outputPorts.map((port) => [port.id, port]));
      return {
        seesAll,
        product: {
          slug: row.slug,
          description: row.description ?? '',
          version: targets[at].version,
          guidance: parseGuidance(row.context),
          semantics: semantics[at],
          objects,
          termKeys,
          ports: targets[at].ports.map((port) => ({
            ...port,
            description: port.description,
            guidance: parseGuidance(about.get(port.id)?.context),
          })),
          sees: (portId, column) =>
            seesAll || seesColumn(access.get(portId), column),
        },
      };
    });
  }

  private withSemantics(slug?: string) {
    return this.prisma.dataProduct.findMany({
      where: {
        ...(slug === undefined ? {} : { slug }),
        lifecycleStatus: { notIn: ['proposed', 'draft', 'retired'] },
        NOT: { semantics: { equals: {} } },
      },
      include: { outputPorts: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Which tables hold business objects, or the one named by a term: only
   * columns the caller may see are named.
   */
  async heldObjects(termKey?: string): Promise<HeldObjectDto[]> {
    const rows = (await this.withSemantics()).filter((row) =>
      Object.values(parseSemantics(row.semantics).tables).some((t) => t.holds),
    );
    if (!rows.length) return [];
    const [targets, objects] = await Promise.all([
      Promise.all(rows.map((row) => this.target(row))),
      this.glossary.objects(),
    ]);
    const access = await this.accessTo(targets.flatMap(({ ports }) => ports));
    const wanted = termKey ? objects.get(termKey.toLowerCase()) : undefined;
    if (termKey && !wanted) return [];
    return rows.flatMap((row, at) =>
      this.view(targets[at], access, objects, false).tables.flatMap(
        ({ id, name, label, sqlName, holds }): HeldObjectDto[] =>
          holds && (!wanted || holds.termKey === wanted.term.key)
            ? [
                {
                  product: { id: row.id, slug: row.slug, name: row.name },
                  table: { id, name, label, sqlName },
                  ...holds,
                },
              ]
            : [],
      ),
    );
  }

  private view(
    target: Target,
    access: ReadonlyMap<string, PortAccess>,
    objects: Objects,
    mayEdit: boolean,
  ): ProductMetricsDto {
    const { semantics, ports } = target;
    const portOf = new Map(ports.map((port) => [port.id, port]));
    const nameOf = (id: string) => portOf.get(id)?.portName;
    const seen = (portId: string, column: string) =>
      seesColumn(access.get(portId), column);
    return {
      version: target.version,
      isMain: target.isMain,
      mayEdit,
      tables: ports.map((port) => {
        const table = semantics.tables[port.id];
        const own = access.get(port.id)!;
        const object = table?.holds ? objects.get(table.holds.termKey) : null;
        const fromGlossary = glossaryWords(table?.holds ?? null, objects);
        return {
          id: port.id,
          name: port.portName,
          label: port.displayName,
          sqlName: port.sqlName.join('.'),
          assetId: port.assetId,
          access: own.state,
          rowFiltered: own.rowFiltered,
          key: (table?.key ?? []).filter((name) => seen(port.id, name)),
          timeColumn:
            table?.timeColumn && seen(port.id, table.timeColumn)
              ? table.timeColumn
              : null,
          columns: port.columns
            .filter((column) => seen(port.id, column.name))
            .map((column) => {
              const words = {
                ...fromGlossary.get(column.name.toLowerCase()),
                ...table?.columns[column.name],
              };
              const state = own.stateOf(column.name);
              return {
                name: column.name,
                type: column.type,
                label: words.label ?? null,
                description: words.description ?? null,
                isDate: isTimeType(column.type),
                mask: state === 'clear' ? null : state,
                // Hashed groups are right as long as no two meet in one hash.
                canGroup:
                  words.groupBy !== false &&
                  survives('distinct', state, {
                    textLike: isTextLike(column.type),
                    onlyKey: sameSet(table?.key ?? [], [column.name]),
                    keyHashSafe: table?.keyChecked?.hashSafe === true,
                  }),
              };
            }),
          holds: object
            ? {
                termKey: object.term.key,
                term: object.term.term,
                properties: object.properties.flatMap((property) => {
                  const column = table?.holds?.properties[property.id];
                  return column && seen(port.id, column)
                    ? [
                        {
                          id: property.id,
                          name: property.name,
                          label: property.label,
                          column,
                        },
                      ]
                    : [];
                }),
              }
            : null,
        };
      }),
      links: semantics.links
        .filter(
          (link) =>
            link.fromColumns.every((name) => seen(link.from, name)) &&
            link.toColumns.every((name) => seen(link.to, name)),
        )
        .map(({ id, name, from, to, fromColumns, toColumns, cardinality }) => ({
          id,
          name,
          from,
          to,
          fromColumns,
          toColumns,
          cardinality,
        })),
      metrics: semantics.metrics.map((metric) => {
        // R5: how it is worked out is for those who see every column in it.
        const open =
          mayEdit || metric.uses.every((use) => seen(use.port, use.column));
        return {
          id: metric.id,
          reference: referenceOf(metric, nameOf),
          name: metric.name,
          label: metric.label,
          description: metric.description,
          table: metric.table,
          unit: metric.unit,
          format: metric.format,
          decimals: metric.decimals,
          betterWhen: metric.betterWhen,
          termId: metric.termId,
          calculation: open ? metric.calculation : null,
          sql: open ? metric.sql : null,
          readiness: readinessOf(metric, semantics, portOf, access),
          splitBy: reachableFrom(metric, semantics.links),
        };
      }),
    };
  }

  /** Answers like any query: a run to follow, then its result. */
  async query(productId: string, body: MetricQueryDto): Promise<QueryRunView> {
    const { input, refused } = await this.question(productId, body);
    return (await this.runs.runMetrics(input, refused)).view;
  }

  /** Asks and waits for the rows, for an agent. */
  async queryAndRead(
    productId: string,
    body: MetricQueryDto,
    maxRows: number,
  ): ReturnType<QueryRunService['runAndRead']> {
    const { input, refused } = await this.question(productId, body);
    return this.runs.readWhenDone(
      await this.runs.runMetrics(input, refused),
      maxRows,
    );
  }

  private async question(productId: string, body: MetricQueryDto) {
    const row = await this.products.findProductOrThrow(productId);
    const target = await this.target(row, body.version);
    const { semantics, ports } = target;
    const nameOf = (id: string) => ports.find((p) => p.id === id)?.portName;
    const question = {
      metrics: body.metrics,
      ...(body.groupBy?.length ? { groupBy: body.groupBy } : {}),
      ...(body.filters?.length ? { filters: body.filters } : {}),
      ...(body.orderBy?.length ? { orderBy: body.orderBy } : {}),
      ...(body.limit ? { limit: body.limit } : {}),
    };
    const input = {
      dataProductId: row.id,
      version: target.version,
      question,
      metricQuery: {},
      tables: [] as string[],
      format: body.format,
    };
    const notFound = (
      name: string,
    ): { input: typeof input; refused: RunError } => ({
      input,
      refused: {
        code: 'metric_not_found',
        message: `There is no metric or column called ${name}.`,
        details: { name },
      },
    });
    const asked: SemanticMetric[] = [];
    for (const name of body.metrics) {
      const metric =
        semantics.metrics.find((m) => referenceOf(m, nameOf) === name) ??
        semantics.metrics.find((m) => m.name === name);
      if (!metric) return notFound(name);
      asked.push(metric);
    }
    const others = new Set<string>();
    for (const { column } of [
      ...(body.groupBy ?? []),
      ...(body.filters ?? []),
    ]) {
      const port = ports.find((p) => p.portName === column.split('.')[0]);
      if (!port) return notFound(column);
      others.add(port.id);
    }
    const read = new Set(portsFor(semantics, asked, [...others]));
    const used = ports.filter((port) => read.has(port.id));
    return {
      input: {
        ...input,
        tables: used.map((port) => port.sqlName.join('.')),
        metricQuery: {
          ...question,
          metrics: asked.map((metric) => referenceOf(metric, nameOf)),
          model: workerModel(semantics, used),
        },
      },
      refused: undefined,
    };
  }

  /** The metrics and tables of the main version, or of one still served. */
  private async target(row: ProductRow, version?: string): Promise<Target> {
    const wanted = version?.trim();
    const address = (portName: string): [string, string, string] => [
      'products',
      row.slug,
      portName,
    ];
    if (!wanted || wanted === row.currentVersion) {
      return {
        version: row.currentVersion ?? '',
        isMain: true,
        semantics: parseSemantics(row.semantics),
        ports: row.outputPorts
          .filter(isPort)
          .filter(isLive)
          .map((port) => ({
            ...semanticPortOf(port),
            assetId: port.backingAssetId,
            sqlName: address(port.portName),
            description: port.description ?? '',
          })),
      };
    }
    const found = await this.prisma.dataProductVersion.findFirst({
      where: { dataProductId: row.id, version: wanted },
    });
    if (!found) {
      throw new NotFoundException('This Data Product has no such version.');
    }
    const copies = new Map(
      row.outputPorts
        .filter((port) => port.versionId === found.id)
        .filter(isLive)
        .map((port) => [port.portName, port]),
    );
    if (found.status !== 'served' || !copies.size) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'VERSION_RETIRED',
        message: `Version ${wanted} is retired and answers no questions. Ask the main version${row.currentVersion ? `, ${row.currentVersion}` : ''}.`,
      });
    }
    return {
      version: wanted,
      isMain: false,
      semantics: parseSemantics(found.semanticsSnapshot),
      ports: parseVersionPorts(found.portsSnapshot).flatMap((port) => {
        const portName = versionPortName(port.portName, wanted);
        const copy = copies.get(portName);
        return copy
          ? [
              {
                ...semanticPortOf(port),
                assetId: copy.backingAssetId,
                sqlName: address(portName),
                description: port.description,
              },
            ]
          : [];
      }),
    };
  }

  /** How the caller, or `principal`, reads each port: the catalog, and what arrives masked. */
  private async accessTo(
    ports: readonly { id: string; assetId: string }[],
    principal?: DataPrincipal,
  ): Promise<Map<string, PortAccess>> {
    const catalog = await this.catalog.catalog(principal);
    const tables = new Map(
      catalog.sources.flatMap((source) =>
        source.tables.map((table) => [table.assetId, table] as const),
      ),
    );
    // Together they share the catalogs of the groups that own them. One port
    // that cannot be read refuses all, so then each is asked on its own.
    const wanted = [...new Set(ports.map(({ assetId }) => assetId))].filter(
      (assetId) => tables.get(assetId)?.canQuery,
    );
    const together = await this.resolver.resolve(wanted);
    const resolvedOf = new Map(
      'refused' in together
        ? []
        : wanted.map((assetId, at) => [assetId, together.ports[at]] as const),
    );
    return new Map(
      await Promise.all(
        ports.map(async ({ id, assetId }): Promise<[string, PortAccess]> => {
          const table = tables.get(assetId);
          if (!table?.canQuery) {
            const closed = table?.reason && table.reason !== LOCKED_REASON;
            return [id, closedPort(closed ? 'unavailable' : 'no_access')];
          }
          const resolved =
            resolvedOf.get(assetId) ?? (await this.resolvedPort(assetId));
          return [
            id,
            resolved
              ? openPort(table, arrivingMasks(resolved))
              : closedPort('unavailable'),
          ];
        }),
      ),
    );
  }

  private async resolvedPort(assetId: string) {
    const resolved = await this.resolver.resolve([assetId]);
    return 'refused' in resolved ? null : resolved.ports[0];
  }

  // ── Draft ───────────────────────────────────────────────────────────────

  private async editable(productId: string) {
    const { row, person } = await this.products.editableProduct(productId);
    if (row.lifecycleStatus === 'retired') {
      throw new ConflictException('This Data Product is retired.');
    }
    return { row, person };
  }

  async draft(productId: string): Promise<SemanticsDraftDto> {
    const { row, person } = await this.products.editableProduct(productId);
    return this.draftView(row, person);
  }

  async saveDraft(
    productId: string,
    body: SaveSemanticsDraftDto,
  ): Promise<SemanticsDraftDto> {
    const { row, person } = await this.editable(productId);
    let semantics: ProductSemantics;
    try {
      semantics = readDraftSemantics(body.semantics);
    } catch (error) {
      if (!(error instanceof SemanticsError)) throw error;
      throw new BadRequestException(error.message);
    }
    const saved = await this.prisma.dataProduct.updateMany({
      where: { id: row.id, semanticsDraftVersion: body.draftVersion },
      data: {
        semanticsDraft: jsonOf({
          semantics,
          check: storedDraft(row)?.check ?? null,
        }),
        semanticsDraftVersion: body.draftVersion + 1,
        updatedBy: person.actorRef,
      },
    });
    if (!saved.count) throw draftChanged();
    this.products.recordAudit(
      'data-products.metrics.draft',
      row.id,
      `products.${row.slug}`,
      [{ field: 'metrics', to: String(semantics.metrics.length) }],
      [],
    );
    return this.draftView(
      await this.products.findProductOrThrow(row.id),
      person,
    );
  }

  /** What an import starts from: the draft as it is, and what it may name. */
  async forImport(productId: string) {
    const { row } = await this.editable(productId);
    const about = new Map(row.outputPorts.map((port) => [port.id, port]));
    return {
      draftVersion: row.semanticsDraftVersion,
      semantics: storedDraft(row)?.semantics ?? parseSemantics(row.semantics),
      ports: livePorts(row).map((port) => ({
        ...port,
        sqlName: `products.${row.slug}.${port.portName}`,
        description: about.get(port.id)?.description ?? '',
      })),
    };
  }

  /** Forget the draft: editing starts from what readers have. */
  async discardDraft(
    productId: string,
    draftVersion: number,
  ): Promise<SemanticsDraftDto> {
    const { row, person } = await this.editable(productId);
    const dropped = await this.prisma.dataProduct.updateMany({
      where: { id: row.id, semanticsDraftVersion: draftVersion },
      data: {
        semanticsDraft: Prisma.DbNull,
        semanticsDraftVersion: draftVersion + 1,
        updatedBy: person.actorRef,
      },
    });
    if (!dropped.count) throw draftChanged();
    return this.draftView(
      await this.products.findProductOrThrow(row.id),
      person,
    );
  }

  private async draftView(
    row: ProductRow,
    person: ClsPerson,
  ): Promise<SemanticsDraftDto> {
    const stored = storedDraft(row);
    const published = parseSemantics(row.semantics);
    const semantics = stored?.semantics ?? published;
    const ports = livePorts(row);
    const versions = await this.prisma.dataProductVersion.findMany({
      where: { dataProductId: row.id },
      select: { version: true, status: true, semanticsSnapshot: true },
    });
    const next = unpublishedSemantics(
      published,
      semantics,
      versions,
      (id) => ports.find((port) => port.id === id)?.displayName ?? '',
    );
    const check = stored?.check ?? null;
    const groups = Object.entries(check?.groups ?? {});
    const names = await this.products.names(
      groups.map(([id]) => `group:${id}`),
    );
    return {
      draftVersion: row.semanticsDraftVersion,
      hasDraft: stored !== null,
      semantics: semantics as unknown as Record<string, unknown>,
      tables: ports.map((port) => ({
        id: port.id,
        name: port.portName,
        label: port.displayName,
        sqlName: `products.${row.slug}.${port.portName}`,
        columns: port.columns,
      })),
      problems: [
        ...problemsOf(semantics, ports),
        ...holdsProblems(semantics, ports, await this.objectsOf(semantics)),
      ],
      next: next && {
        version: nextVersion(
          versions.map((version) => version.version),
          next.bump,
        ),
        ...next,
      },
      check: check && {
        status: isLost(check) ? 'failed' : check.status,
        current: isCurrent(check, row),
        startedAt: check.startedAt,
        finishedAt: check.finishedAt,
        problems: check.problems,
        tables: Object.entries(check.tables).map(([id, table]) => ({
          id,
          ...table,
        })),
        links: Object.entries(check.links).map(([id, link]) => ({
          id,
          ...link,
        })),
        metrics: Object.entries(check.metrics).map(([id, metric]) => ({
          id,
          sql: metric.sql,
          // Worked out with the rights of whoever checked: only theirs.
          value: check.by === person.actorRef ? metric.value : null,
          valueHidden: check.by !== person.actorRef,
        })),
        groups: groups.map(([id, without]) => ({
          id,
          name: names.get(`group:${id}`) ?? id,
          without,
        })),
      },
    };
  }

  // ── Check ───────────────────────────────────────────────────────────────

  /**
   * Look at the draft with the caller's rights: keys, links, one value per
   * metric (01 §5). Runs in the background; the draft says when it is done.
   */
  async check(
    productId: string,
    draftVersion: number,
  ): Promise<SemanticsDraftDto> {
    const { row, person } = await this.editable(productId);
    if (row.semanticsDraftVersion !== draftVersion) throw draftChanged();
    const semantics =
      storedDraft(row)?.semantics ?? parseSemantics(row.semantics);
    const started = newCheck(row, person, draftVersion);
    if (!(await this.storeCheck(row.id, semantics, started))) {
      throw draftChanged();
    }
    void this.runCheck(row, semantics, started)
      .catch((error: unknown): StoredCheck => {
        this.logger.error(
          `Check of the metrics of ${row.slug}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
        );
        return {
          ...started,
          status: 'failed',
          problems: [
            {
              code: 'calculation',
              message: 'The check stopped. Start it again.',
            },
          ],
        };
      })
      .then((check) =>
        this.storeCheck(row.id, semantics, {
          ...check,
          finishedAt: new Date().toISOString(),
        }),
      )
      .catch((error: unknown) =>
        this.logger.error(`Could not store a check: ${String(error)}`),
      );
    return this.draftView(
      await this.products.findProductOrThrow(row.id),
      person,
    );
  }

  /**
   * Only while the draft is the one it looked at, and the end of a check only
   * while no other was started: the slower of two must not have the last word.
   */
  private async storeCheck(
    productId: string,
    semantics: ProductSemantics,
    check: StoredCheck,
  ): Promise<boolean> {
    const stored = await this.prisma.dataProduct.updateMany({
      where: {
        id: productId,
        semanticsDraftVersion: check.draftVersion,
        ...(check.status === 'running'
          ? {}
          : {
              semanticsDraft: { path: ['check', 'id'], equals: check.id },
            }),
      },
      data: { semanticsDraft: jsonOf({ semantics, check }) },
    });
    return stored.count > 0;
  }

  private async runCheck(
    row: ProductRow,
    semantics: ProductSemantics,
    started: StoredCheck,
    { groups = true }: { groups?: boolean } = {},
  ): Promise<StoredCheck> {
    const { ports } = await this.target(row);
    const portOf = new Map(ports.map((port) => [port.id, port]));
    const problems = [
      ...problemsOf(semantics, ports),
      ...holdsProblems(semantics, ports, await this.objectsOf(semantics)),
    ];
    const done = (more: Partial<StoredCheck> = {}): StoredCheck => ({
      ...started,
      ...more,
      status: problems.length ? 'failed' : 'passed',
      problems,
    });
    // A query over names that are not there would only say so again.
    if (problems.some((problem) => !WORDS_ONLY.has(problem.code))) {
      return done();
    }
    const access = await this.accessTo(ports);
    const label = (id: string) => portOf.get(id)?.displayName ?? '';

    const keyed = ports.filter((port) => semantics.tables[port.id]?.key.length);
    const tables: StoredCheck['tables'] = {};
    await inTurns(keyed, async (port) => {
      const { key } = semantics.tables[port.id];
      const reads = access.get(port.id)!;
      const say = (
        code: SemanticProblem['code'],
        message: string,
        detail?: string,
      ) =>
        void problems.push({
          code,
          portId: port.id,
          message,
          ...(detail ? { detail } : {}),
        });
      if (reads.state !== 'readable') {
        return say('not_readable', `You cannot read ${port.displayName}.`);
      }
      if (key.some((name) => reads.stateOf(name) !== 'clear')) {
        return say(
          'needs_clear',
          `You see the key of ${port.displayName} masked. Someone who reads it in clear has to check.`,
        );
      }
      if (reads.rowFiltered) {
        return say(
          'needs_all_rows',
          `You see only some rows of ${port.displayName}. Someone who sees all of them has to check.`,
        );
      }
      const counted = await this.ask(keyCounts(port, key));
      if ('error' in counted) {
        return say(
          'not_readable',
          `${port.displayName} could not be read.`,
          counted.error,
        );
      }
      const { rows, empty, different, hashed } = counted.row;
      if (empty) {
        say(
          'key_empty',
          `The key of ${port.displayName} is empty in ${empty} rows.`,
          String(empty),
        );
      }
      if (different < rows - empty) {
        say(
          'key_not_unique',
          `The key of ${port.displayName} is not unique: ${rows} rows, ${different} different keys.`,
          `${rows}/${different}`,
        );
      }
      tables[port.id] = { rows: rows, hashSafe: hashed === different };
    });

    const sound = new Set(
      keyed
        .map((port) => port.id)
        .filter((id) => !problems.some((problem) => problem.portId === id)),
    );
    const links: StoredCheck['links'] = {};
    await inTurns(semantics.links, async (link) => {
      const [from, to] = [portOf.get(link.from)!, portOf.get(link.to)!];
      const reads = access.get(from.id)!;
      if (!sound.has(to.id)) return;
      const say = (
        code: SemanticProblem['code'],
        message: string,
        detail?: string,
      ) =>
        void problems.push({
          code,
          linkId: link.id,
          message,
          ...(detail ? { detail } : {}),
        });
      if (reads.state !== 'readable') {
        return say('not_readable', `You cannot read ${from.displayName}.`);
      }
      if (link.fromColumns.some((name) => reads.stateOf(name) !== 'clear')) {
        return say(
          'needs_clear',
          `You see a column that links ${from.displayName} masked. Someone who reads it in clear has to check.`,
        );
      }
      const counted = await this.ask(linkCounts(from, to, link));
      if ('error' in counted) {
        return say(
          'calculation',
          `${label(link.from)} and ${label(link.to)} could not be linked.`,
          counted.error,
        );
      }
      const { rows, matched, hashed } = counted.row;
      if (rows && !matched) {
        say(
          'link_no_match',
          `No row of ${from.displayName} finds one in ${to.displayName}.`,
        );
      }
      links[link.id] = {
        rows: rows,
        matched: matched,
        hashSafe:
          hashed === matched &&
          tables[to.id].hashSafe &&
          (link.cardinality === 'many_to_one' ||
            tables[from.id]?.hashSafe === true),
      };
    });

    const metrics: StoredCheck['metrics'] = {};
    const ready = semantics.metrics.filter((metric) =>
      namedPorts(metric, ports).every((id) => sound.has(id)),
    );
    await inTurns(chunksOf(ready, ports), async (chunk) => {
      Object.assign(
        metrics,
        await this.checkMetrics(row, semantics, ports, chunk, problems),
      );
    });
    return done({
      tables,
      links,
      metrics,
      ...(groups
        ? {
            // What this check found out about keys and links decides with it.
            groups: await this.refusedTo(
              row.id,
              ports,
              withCheck(semantics, { ...started, tables, links, metrics }),
            ),
          }
        : {}),
    });
  }

  /**
   * Who gets no number, before it is published: every group with access to
   * the product, asked with its own rights. A member may see more or less.
   */
  private async refusedTo(
    productId: string,
    ports: readonly TargetPort[],
    checked: ProductSemantics,
  ): Promise<Record<string, string[]>> {
    const portOf = new Map(ports.map((port) => [port.id, port]));
    const grants = await this.prisma.dataProductGrant.findMany({
      where: {
        dataProductId: productId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { groupId: true },
      orderBy: { createdAt: 'asc' },
      take: GROUPS_CHECKED,
    });
    const out: Record<string, string[]> = {};
    for (const { groupId } of grants) {
      if (out[groupId]) continue;
      const principal = await this.resolver.principalForGroup(groupId);
      if (!principal) continue;
      const access = await this.accessTo(ports, principal);
      out[groupId] = checked.metrics
        .filter(
          (metric) =>
            // Without uses nobody worked it out, which the check says itself.
            metric.uses.length > 0 &&
            readinessOf(metric, checked, portOf, access).state === 'refused',
        )
        .map((metric) => metric.id);
    }
    return out;
  }

  private async checkMetrics(
    row: ProductRow,
    semantics: ProductSemantics,
    ports: readonly TargetPort[],
    chunk: readonly SemanticMetric[],
    problems: SemanticProblem[],
  ): Promise<StoredCheck['metrics']> {
    const nameOf = (id: string) => ports.find((p) => p.id === id)?.portName;
    const read = new Set(chunk.flatMap((metric) => namedPorts(metric, ports)));
    const used = ports.filter((port) => read.has(port.id));
    const question = {
      metrics: chunk.map((metric) => referenceOf(metric, nameOf)),
    };
    const {
      run,
      row: values,
      explained,
    } = await patiently(() =>
      this.runs.checkMetrics({
        dataProductId: row.id,
        version: row.currentVersion ?? '',
        question,
        tables: used.map((port) => port.sqlName.join('.')),
        metricQuery: {
          ...question,
          model: workerModel(
            // A formula may only name metrics of tables that are read.
            {
              ...semantics,
              metrics: semantics.metrics.filter((metric) =>
                namedPorts(metric, ports).every((id) => read.has(id)),
              ),
            },
            used,
            { explain: true },
          ),
        },
      }),
    );
    if (run.status !== 'SUCCESS') {
      if (chunk.length > 1) {
        // One of them: ask each on its own to name it.
        const each: StoredCheck['metrics'] = {};
        for (const metric of chunk) {
          Object.assign(
            each,
            await this.checkMetrics(row, semantics, ports, [metric], problems),
          );
        }
        return each;
      }
      const [metric] = chunk;
      const code = run.error?.code ?? '';
      problems.push({
        metricId: metric.id,
        ...(code === 'metric_no_access' || code === 'metric_unavailable'
          ? {
              code: 'not_readable',
              message: `You cannot read a table ${metric.label} needs.`,
            }
          : NOT_CLEAR.has(code)
            ? {
                code: 'needs_clear',
                message: `You see a column of ${metric.label} masked. Someone who reads it in clear has to check.`,
              }
            : {
                code: 'calculation',
                message: `${metric.label || metric.name} cannot be calculated.`,
              }),
        detail: run.error?.message ?? '',
      });
      return {};
    }
    const portByName = new Map(ports.map((port) => [port.portName, port.id]));
    const out: StoredCheck['metrics'] = {};
    for (const metric of chunk) {
      const reference = referenceOf(metric, nameOf);
      const told = explained.find((entry) => entry.metric === reference);
      const column = run.metricQuery?.columns.find(
        (entry) => entry.of === reference,
      );
      out[metric.id] = {
        sql: told?.sql ?? '',
        uses: (told?.uses ?? []).flatMap((use) => {
          const port = portByName.get(use.table);
          return port && (USE_ROLES as readonly string[]).includes(use.as)
            ? [{ port, column: use.column, as: use.as as UseRole }]
            : [];
        }),
        value: valueOf(values[String(column?.name)]),
      };
    }
    return out;
  }

  /** One row of counts, by the same road as every query of the caller. */
  private async ask(
    sql: string,
  ): Promise<{ row: Record<string, number> } | { error: string }> {
    try {
      const { run, rows } = await patiently(() => this.runs.runAndRead(sql, 1));
      if (run.status !== 'SUCCESS' || !rows[0]) {
        return { error: run.error?.message ?? 'The query failed.' };
      }
      return {
        row: Object.fromEntries(
          Object.entries(rows[0]).map(([name, value]) => [name, Number(value)]),
        ),
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  // ── Proposals ───────────────────────────────────────────────────────────

  /**
   * Works out what an agent proposes, on top of the draft and with the
   * caller's rights, without saving anything.
   */
  async tryProposal(
    productId: string,
    proposal: ProductMetricsProposal,
  ): Promise<ProposalTrial> {
    const { row, person } = await this.editable(productId);
    return (await this.tried(row, person, proposal)).trial;
  }

  private async tried(
    row: ProductRow,
    person: ClsPerson,
    proposal: ProductMetricsProposal,
    keep?: ProductSemantics,
  ) {
    const draft = storedDraft(row)?.semantics ?? parseSemantics(row.semantics);
    const ports = livePorts(row);
    const placed = placedOrRefused(draft, ports, proposal, keep);
    const trial: ProposalTrial = {
      wrong: placed.problems,
      open: [],
      values: [],
    };
    if (!trial.wrong.length) {
      trial.wrong = newProblems(draft, placed.semantics, ports).map(
        (problem) => problem.message,
      );
    }
    if (!trial.wrong.length) {
      const semantics = trialOf(placed, ports);
      const check = await this.runCheck(
        row,
        semantics,
        newCheck(row, person, row.semanticsDraftVersion),
        { groups: false },
      );
      for (const problem of check.problems) {
        (isAboutRights(problem) ? trial.open : trial.wrong).push(
          problem.detail
            ? `${problem.message} ${problem.detail}`
            : problem.message,
        );
      }
      trial.values = semantics.metrics.flatMap((metric) =>
        placed.touched.metrics.has(metric.id) && check.metrics[metric.id]
          ? [{ name: metric.name, value: check.metrics[metric.id].value }]
          : [],
      );
    }
    return { trial, semantics: placed.semantics };
  }

  /** Puts into the draft what a person saw in the chat and agreed to. */
  async applyProposal(
    productId: string,
    proposal: ProductMetricsProposal,
    draftVersion: number,
  ): Promise<SemanticsDraftDto> {
    const { row } = await this.editable(productId);
    const draft = storedDraft(row)?.semantics ?? parseSemantics(row.semantics);
    const placed = placedOrRefused(draft, livePorts(row), proposal);
    if (placed.problems.length) {
      throw new BadRequestException(placed.problems.join(' '));
    }
    return this.saveDraft(row.id, {
      draftVersion,
      semantics: placed.semantics as unknown as Record<string, unknown>,
    });
  }

  /**
   * An agent's own proposal goes into the draft only when it works, and never
   * changes what readers have (R7).
   */
  async propose(
    productId: string,
    proposal: ProductMetricsProposal,
  ): Promise<ProposalTrial & { saved: boolean; draft?: SemanticsDraftDto }> {
    const { row, person } = await this.editable(productId);
    const { trial, semantics } = await this.tried(
      row,
      person,
      proposal,
      parseSemantics(row.semantics),
    );
    if (trial.wrong.length) return { ...trial, saved: false };
    // Trying took a while: a draft someone saved meanwhile is not overwritten.
    const draft = await this.saveDraft(row.id, {
      draftVersion: row.semanticsDraftVersion,
      semantics: semantics as unknown as Record<string, unknown>,
    });
    return { ...trial, saved: true, draft };
  }

  // ── Publish ─────────────────────────────────────────────────────────────

  /** The checked draft becomes a version: 01 §5. */
  async publish(
    productId: string,
    body: PublishSemanticsDto,
  ): Promise<SemanticsDraftDto> {
    const { row, person } = await this.editable(productId);
    const stored = storedDraft(row);
    if (row.semanticsDraftVersion !== body.draftVersion) throw draftChanged();
    if (!stored) {
      throw new BadRequestException(
        'Nothing changed since the last version. Edit the metrics first.',
      );
    }
    const { check, semantics } = stored;
    if (!check || check.status !== 'passed' || !isCurrent(check, row)) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'METRICS_NOT_CHECKED',
        message:
          'Check the metrics first: what was checked last is not what would be published.',
      });
    }
    const view = await this.draftView(row, person);
    if (!view.next) {
      throw new BadRequestException(
        'Nothing changed since the last version. Edit the metrics first.',
      );
    }
    // The glossary may have changed since the check.
    if (view.problems.length) {
      throw new BadRequestException(view.problems[0].message);
    }
    const checked = withCheck(semantics, check);
    const version = await this.products.releaseSemantics(row, person, {
      semantics: checked,
      bump: body.bump,
      makeMain: body.makeMain,
      previous: body.previous,
      changeSummary: body.changeSummary,
    });
    const after = await this.products.findProductOrThrow(row.id);
    if (after.currentVersion === version) {
      // Readers have it: from here on, editing starts from there.
      await this.prisma.dataProduct.updateMany({
        where: { id: row.id, semanticsDraftVersion: body.draftVersion },
        data: {
          semanticsDraft: Prisma.DbNull,
          semanticsDraftVersion: body.draftVersion + 1,
        },
      });
    }
    return this.draftView(
      await this.products.findProductOrThrow(row.id),
      person,
    );
  }

  // ── Suggestions ─────────────────────────────────────────────────────────

  /** Keys, links and first metrics, from the catalog; the check proves them. */
  async suggestions(productId: string): Promise<SemanticsSuggestionsDto> {
    const { row } = await this.products.editableProduct(productId);
    const tables = await this.catalog.tables();
    const tableById = new Map(tables.tables.map((t) => [t.assetId, t]));
    const ports = row.outputPorts.filter(isPort).filter(isLive);

    /** `asset.column` → the output columns that pass it on unchanged. */
    const passedOn = new Map<string, { portId: string; column: string }[]>();
    for (const port of ports) {
      for (const column of parseDatasetColumns(port.columns)) {
        const [from] = column.upstreams;
        if (column.transform !== 'IDENTITY' || column.upstreams.length !== 1) {
          continue;
        }
        const place = columnPlace(from.assetId, from.column);
        passedOn.set(place, [
          ...(passedOn.get(place) ?? []),
          { portId: port.id, column: column.name },
        ]);
      }
    }
    const keys = new Map<string, string[]>();
    for (const port of ports) {
      for (const inputId of port.inputs) {
        const primary = (tableById.get(inputId)?.columns ?? []).filter(
          (column) => column.isPrimaryKey,
        );
        const mapped = primary.flatMap(
          (column) =>
            passedOn
              .get(columnPlace(inputId, column.name))
              ?.filter((entry) => entry.portId === port.id)
              .slice(0, 1) ?? [],
        );
        if (primary.length && mapped.length === primary.length) {
          keys.set(
            port.id,
            mapped.map((entry) => entry.column),
          );
          break;
        }
      }
    }

    const links = new Map<string, SemanticsSuggestionsDto['links'][number]>();
    const add = (from: string, a: string, to: string, b: string) => {
      const pair = [from, to].sort().join();
      if (from === to || links.has(pair)) return;
      links.set(pair, { from, to, fromColumns: [a], toColumns: [b] });
    };
    for (const relation of tables.relations ?? []) {
      if (!relation.fromColumn || !relation.toColumn) continue;
      for (const from of passedOn.get(
        columnPlace(relation.fromAssetId, relation.fromColumn),
      ) ?? []) {
        for (const to of passedOn.get(
          columnPlace(relation.toAssetId, relation.toColumn),
        ) ?? []) {
          add(from.portId, from.column, to.portId, to.column);
        }
      }
    }
    // The same name and type as another table's key: usually a link as well.
    for (const target of ports) {
      const key = keys.get(target.id);
      if (key?.length !== 1) continue;
      const type = semanticPortOf(target).columns.find(
        (column) => column.name === key[0],
      )?.type;
      for (const port of ports) {
        const column = semanticPortOf(port).columns.find(
          (c) => c.name.toLowerCase() === key[0].toLowerCase(),
        );
        const isOwnKey =
          column && sameSet(keys.get(port.id) ?? [], [column.name]);
        if (column && column.type === type && !isOwnKey) {
          add(port.id, column.name, target.id, key[0]);
        }
      }
    }

    const holds = await this.suggestedHolds(row, ports, keys, passedOn);
    for (const link of holds.links) {
      add(link.from, link.fromColumns[0], link.to, link.toColumns[0]);
    }

    return {
      keys: [...keys].map(([table, columns]) => ({ table, columns })),
      holds: holds.tables,
      links: [...links.values()],
      metrics: ports.flatMap((port) =>
        firstMetrics(semanticPortOf(port), [
          ...(keys.get(port.id) ?? []),
          ...[...links.values()].flatMap((link) =>
            link.from === port.id ? link.fromColumns : [],
          ),
        ]),
      ),
    };
  }

  /**
   * What the tables hold, from the terms given to their columns: here, or on
   * the column of the source that a port passes on unchanged.
   */
  private async suggestedHolds(
    row: ProductRow,
    ports: readonly (ProductRow['outputPorts'][number] & {
      backingAssetId: string;
    })[],
    keys: ReadonlyMap<string, readonly string[]>,
    passedOn: ReadonlyMap<string, { portId: string; column: string }[]>,
  ) {
    const objects = await this.glossary.objects();
    if (!objects.size) return { tables: [], links: [] };
    const places = new Map(passedOn);
    for (const port of ports) {
      for (const column of semanticPortOf(port).columns) {
        places.set(columnPlace(port.backingAssetId, column.name), [
          { portId: port.id, column: column.name },
        ]);
      }
    }
    const given = await this.prisma.assetColumnAnnotation.findMany({
      where: {
        termId: { not: null },
        assetId: {
          in: ports.flatMap((port) => [port.backingAssetId, ...port.inputs]),
        },
      },
      select: { assetId: true, columnName: true, termId: true },
    });
    const terms = new Map<string, Map<string, string>>();
    for (const { assetId, columnName, termId } of given) {
      for (const at of places.get(columnPlace(assetId, columnName)) ?? []) {
        const own = terms.get(at.portId) ?? new Map<string, string>();
        // What was said on the port itself wins over its source.
        if (
          termId &&
          !(
            own.has(at.column.toLowerCase()) &&
            passedOn.has(columnPlace(assetId, columnName))
          )
        ) {
          own.set(at.column.toLowerCase(), termId);
        }
        terms.set(at.portId, own);
      }
    }
    // A key the owner already picked counts more than a suggested one.
    const drafted = (
      storedDraft(row)?.semantics ?? parseSemantics(row.semantics)
    ).tables;
    const known = new Map(keys);
    for (const [id, table] of Object.entries(drafted)) {
      if (table.key.length) known.set(id, table.key);
    }
    const tables = suggestHolds(
      ports.map(semanticPortOf),
      known,
      terms,
      objects,
    );
    return { tables, links: linksFromHolds(tables, objects) };
  }
}

const columnPlace = (assetId: string, column: string) =>
  `${assetId}\u0000${column.toLowerCase()}`;

const NOT_CLEAR = new Set([
  'metric_masked',
  'metric_key_masked',
  'metric_hidden_column',
]);

const jsonOf = (value: StoredDraft) =>
  value as unknown as Prisma.InputJsonValue;

const livePorts = (row: ProductRow): SemanticPort[] =>
  row.outputPorts.filter(isPort).filter(isLive).map(semanticPortOf);

const portRevisions = (row: ProductRow): Record<string, number> =>
  Object.fromEntries(
    row.outputPorts
      .filter(isPort)
      .filter(isLive)
      .map((port) => [port.id, port.revision]),
  );

function storedDraft(row: Pick<ProductRow, 'semanticsDraft'>) {
  const raw = row.semanticsDraft as unknown as StoredDraft | null;
  return raw
    ? { semantics: parseSemantics(raw.semantics), check: raw.check ?? null }
    : null;
}

const isLost = (check: StoredCheck) =>
  check.status === 'running' &&
  Date.now() - Date.parse(check.startedAt) > CHECK_LOST_MS;

/** It looked at this draft, over the ports as they are now. */
function isCurrent(check: StoredCheck, row: ProductRow): boolean {
  const now = portRevisions(row);
  return (
    check.draftVersion === row.semanticsDraftVersion &&
    Object.keys(now).length === Object.keys(check.ports).length &&
    Object.entries(now).every(([id, revision]) => check.ports[id] === revision)
  );
}

/** What only the check knows goes with what is published. */
function withCheck(
  semantics: ProductSemantics,
  check: StoredCheck,
): ProductSemantics {
  return {
    ...semantics,
    tables: Object.fromEntries(
      Object.entries(semantics.tables).map(([id, table]) => [
        id,
        {
          ...table,
          keyChecked: check.tables[id]
            ? {
                at: check.finishedAt ?? check.startedAt,
                hashSafe: check.tables[id].hashSafe,
              }
            : null,
        },
      ]),
    ),
    links: semantics.links.map((link) => ({
      ...link,
      hashSafe: check.links[link.id]?.hashSafe === true,
    })),
    metrics: semantics.metrics.map((metric) => ({
      ...metric,
      sql: check.metrics[metric.id]?.sql || null,
      uses: check.metrics[metric.id]?.uses ?? [],
    })),
  };
}

/** A proposal over the limits of a draft is refused like such a draft. */
function placedOrRefused(...args: Parameters<typeof withProposal>) {
  try {
    return withProposal(...args);
  } catch (error) {
    if (!(error instanceof SemanticsError)) throw error;
    throw new BadRequestException(error.message);
  }
}

const newCheck = (
  row: ProductRow,
  person: ClsPerson,
  draftVersion: number,
): StoredCheck => ({
  id: randomUUID(),
  draftVersion,
  ports: portRevisions(row),
  status: 'running',
  by: person.actorRef,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  problems: [],
  tables: {},
  links: {},
  metrics: {},
});

function draftChanged(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code: 'DRAFT_CHANGED',
    message:
      'Someone else saved this draft in the meantime. Reload it to see their version.',
  });
}

const seesColumn = (port: PortAccess | undefined, column: string): boolean =>
  port?.state === 'readable' && port.stateOf(column) !== 'hidden';

const closedPort = (state: 'no_access' | 'unavailable'): PortAccess => ({
  state,
  stateOf: () => 'hidden',
  rowFiltered: false,
});

/**
 * How values of a port look to someone: hidden wins, and a hash of what
 * arrived spoiled repairs nothing (as `guard.py` has it).
 */
export function openPort(
  table: Pick<CatalogTable, 'masks' | 'rowFilter'>,
  arrives: readonly ColumnMask[],
): PortAccess {
  const states = new Map<string, ColumnState>();
  for (const mask of arrives) {
    states.set(mask.column.toLowerCase(), mask.mask ?? 'redact');
  }
  for (const mask of table.masks ?? []) {
    const name = mask.column.toLowerCase();
    const before = states.get(name);
    if (mask.action !== 'mask') states.set(name, 'hidden');
    else if (!before || before === 'hash') {
      states.set(name, mask.mask ?? 'redact');
    }
  }
  return {
    state: 'readable',
    stateOf: (column) => states.get(column.toLowerCase()) ?? 'clear',
    rowFiltered: Boolean(table.rowFilter),
  };
}

/** As many metrics at once as the worker takes, over as few tables. */
function chunksOf(
  metrics: readonly SemanticMetric[],
  ports: readonly SemanticPort[],
): SemanticMetric[][] {
  const out: { metrics: SemanticMetric[]; ports: Set<string> }[] = [];
  for (const metric of metrics) {
    const needs = namedPorts(metric, ports);
    const open = out.find(
      (chunk) =>
        chunk.metrics.length < METRICS_PER_RUN &&
        new Set([...chunk.ports, ...needs]).size <= MAX_LINKED_TABLES,
    );
    if (open) {
      open.metrics.push(metric);
      needs.forEach((id) => open.ports.add(id));
    } else {
      out.push({ metrics: [metric], ports: new Set(needs) });
    }
  }
  return out.map((chunk) => chunk.metrics);
}

/** A few at a time: a check must not take every query slot of the person. */
async function inTurns<T>(
  items: readonly T[],
  work: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: QUERIES_AT_ONCE }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        await work(item);
      }
    }),
  );
}

/** Waits for a query slot instead of failing the whole check. */
async function patiently<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      const busy =
        error instanceof ConflictException &&
        (error.getResponse() as { code?: string }).code === 'TOO_MANY_QUERIES';
      if (!busy || attempt >= 15) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

const valueOf = (value: unknown): string | number | null => {
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'bigint' || typeof value === 'boolean') {
    return String(value);
  }
  return value == null ? null : JSON.stringify(value);
};
