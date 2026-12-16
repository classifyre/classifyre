import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AssetType, DetectorType, FindingStatus, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../prisma.service';
import { ActorContextService } from '../identity/actor-context.service';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import {
  AuditTrailService,
  type AuditChange,
} from '../identity/audit-trail.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { AccessManagementService } from '../identity/access-management.service';
import type { Principal } from '../identity/identity.service';
import {
  CLS_PERSON,
  CLS_PRINCIPAL,
  type ClsPerson,
} from '../identity/iam-access-policy';
import type { Capability } from '../identity/capabilities';
import { resourceScopeId } from '../identity/tenancy.service';
import {
  DATA_RESOURCE,
  assetResource,
  dataProductResource,
  governanceResources,
  outputPortResource,
  sourceResource,
} from '../identity/audit-resources';
import { governedDataScope } from '../governance/governance-filter';
import {
  effectiveRoles,
  holdsRole,
  type Classification,
} from '../governance/governance-rules';
import { GovernanceNotifier } from '../governance/governance-notifier';
import { QualityService } from '../governance/quality.service';
import {
  QueryCatalogService,
  type CatalogTable,
  type QueryCatalog,
} from '../data-query/query-catalog.service';
import { QueryRunService } from '../data-query/query-run.service';
import {
  DataProductResolver,
  governedTableSql,
} from '../data-query/data-product-resolver';
import { DATA_PRODUCT_SQL_NAME, sqlIdentifier } from '../data-query/sql-names';
import {
  datasetColumns,
  detectBreakingSchemaChanges,
  governedTableColumns,
  parseDatasetColumns,
  type DatasetColumn,
  type DescribedLineage,
  type SchemaBreakingChangeSummary,
} from '../data-query/dataset-floor';
import { DomainEventsService } from '../events/domain-events.service';
import { groupRowsOf, rowProblems } from './data-product-input-rows';
import {
  bumpSemver,
  computeProductHealth,
  evaluateCertificationGate,
  type DataProductBadge,
  type DataProductLifecycleStatus,
  type ProductHealthSummary,
} from './data-product-health';
import {
  buildOdpsManifest,
  parseOdpsYaml,
  serializeOdpsYaml,
} from './data-products-odps';
import type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductColumnDto,
  DataProductDto,
  DataProductGrantDto,
  DataProductInputPortDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  DataProductSlaMetadataDto,
  DataProductSummaryDto,
  DecideDataProductAccessRequestDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  InitialOutputPortInputDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
} from './data-products.dto';

const NAME_MAX = 120;
const SLUG_MAX = 63;
const DESCRIPTION_MAX = 4000;
const SQL_MAX = 100_000;

interface PreparedPort {
  portType: 'live_sql' | 'governed_table';
  sqlDefinition: string | null;
  sourceAssetId: string | null;
  selectedColumns: string[];
  inputIds: string[];
  inputKinds: Map<
    string,
    { kind: 'catalog_asset' | 'upstream_output_port'; upstreamPortId?: string }
  >;
  inputNames: string[];
  columns: DatasetColumn[];
  lineage: DescribedLineage[];
  sqlOf: Map<string, string>;
}

/**
 * Governed Data Products (RFC-DP-001): multi-port consumption packages
 * exposing 1..N Output Ports (`live_sql` | `governed_table`) under
 * `products.<slug>.<port_name>` with auto-derived Input Ports, strict-floor
 * mask inheritance, unified product grants, certification gate, health rollup,
 * upstream owner Block controls, and Bitol ODPS v1.0 ↔ ODCS interoperability.
 */
@Injectable()
export class DataProductsService implements OnModuleInit {
  private readonly logger = new Logger(DataProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly actors: ActorContextService,
    private readonly directory: ActorDirectoryService,
    private readonly audit: AuditTrailService,
    private readonly catalog: QueryCatalogService,
    private readonly runs: QueryRunService,
    private readonly resolver: DataProductResolver,
    private readonly access: AccessManagementService,
    private readonly notifier: GovernanceNotifier,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    @Optional() private readonly events?: DomainEventsService,
    @Optional() private readonly quality?: QualityService,
  ) {}

  onModuleInit(): void {
    this.resolver.onUnavailable(
      async ({ dataProductId, outputPortId, reason }) => {
        const port = await this.prisma.dataProductOutputPort.findUnique({
          where: { id: outputPortId },
          include: {
            dataProduct: {
              select: {
                id: true,
                slug: true,
                name: true,
                ownerUserRef: true,
                stewardUserRefs: true,
              },
            },
          },
        });
        if (!port) return;
        await this.recomputeHealth(dataProductId);
        await this.notifier.dataProductUnavailable({
          dataProductId,
          outputPortSqlName: `products.${port.dataProduct.slug}.${port.portName}`,
          ownerRefs: [
            port.dataProduct.ownerUserRef,
            ...port.dataProduct.stewardUserRefs,
          ],
          reason,
        });
      },
    );

    this.quality?.onEvaluationFinished(async (assetIds) => {
      await this.recomputeHealthForBackingAssets(assetIds);
    });

    this.access.onGrantChanged(async (event) => {
      if (event.subjectType === 'group') {
        await this.reconcileOwningGroupAccess(event.subjectId);
      }
    });
  }

  // ── Identity helpers ────────────────────────────────────────────────────

  /** Current request's authenticated Principal from CLS. */
  currentPrincipal(): Principal {
    const principal = this.cls.isActive()
      ? this.cls.get<Principal | undefined>(CLS_PRINCIPAL)
      : undefined;
    if (!principal) {
      throw new ForbiddenException('Sign in to manage Data Products.');
    }
    return principal;
  }

  private person(): ClsPerson {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
    if (!person) {
      throw new ForbiddenException('Sign in to manage Data Products.');
    }
    return person;
  }

  private optionalPerson(): ClsPerson | undefined {
    return this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
  }

  private workspaceId(): string {
    const id = this.actors.workspaceId();
    if (!id) throw new BadRequestException('No workspace.');
    return id;
  }

  private async can(capability: Capability): Promise<boolean> {
    return (await this.policy.check(this.actors.current(), capability)).allow;
  }

  private async names(refs: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(refs.filter(Boolean))];
    if (!unique.length) return new Map();
    try {
      const resolved = await this.directory.resolve(unique);
      return new Map(
        resolved.map((actor) => [actor.ref, actor.path ?? actor.displayName]),
      );
    } catch {
      return new Map();
    }
  }

  /** The workspace's built-in `products` source (never scanned, never deleted). */
  async systemSource(): Promise<{ id: string; sqlName: string }> {
    const found = await this.prisma.source.findFirst({
      where: { type: AssetType.DATA_PRODUCT },
      select: { id: true, sqlName: true },
    });
    if (found) {
      return {
        id: found.id,
        sqlName: found.sqlName ?? DATA_PRODUCT_SQL_NAME,
      };
    }
    try {
      const created = await this.prisma.source.create({
        data: {
          name: 'Data products',
          description:
            'Governed Data Products exposed as SQL output ports. Built in: never scanned, never deleted.',
          type: AssetType.DATA_PRODUCT,
          config: { type: 'DATA_PRODUCT' },
          sqlName: DATA_PRODUCT_SQL_NAME,
        },
        select: { id: true, sqlName: true },
      });
      this.catalog.invalidate();
      return {
        id: created.id,
        sqlName: created.sqlName ?? DATA_PRODUCT_SQL_NAME,
      };
    } catch {
      const again = await this.prisma.source.findFirstOrThrow({
        where: { type: AssetType.DATA_PRODUCT },
        select: { id: true, sqlName: true },
      });
      return {
        id: again.id,
        sqlName: again.sqlName ?? DATA_PRODUCT_SQL_NAME,
      };
    }
  }

  // ── Options & Storefront Listing ────────────────────────────────────────

  async options(): Promise<DataProductOptionsDto> {
    const person = this.optionalPerson();
    if (!person) {
      return {
        canPublish: false,
        viaRole: false,
        groups: [],
        domains: [],
        editableProducts: [],
      };
    }
    const viaRole = await this.can('data_product.publish');
    const governed = viaRole
      ? null
      : await governedDataScope(this.prisma, person);
    const canManageAll = await this.can('data_product.manage');
    const [names, domainRows, products] = await Promise.all([
      this.names(person.groupIds.map((id) => `group:${id}`)),
      this.prisma.dataProduct.findMany({
        distinct: ['domain'],
        select: { domain: true },
        orderBy: { domain: 'asc' },
      }),
      this.prisma.dataProduct.findMany({
        where: { lifecycleStatus: { not: 'retired' } },
        select: {
          id: true,
          slug: true,
          name: true,
          domain: true,
          owningGroupId: true,
          ownerUserRef: true,
          stewardUserRefs: true,
        },
        orderBy: [{ domain: 'asc' }, { name: 'asc' }],
      }),
    ]);

    const editableProducts = products
      .filter(
        (p) =>
          canManageAll ||
          p.ownerUserRef === person.actorRef ||
          p.stewardUserRefs.includes(person.actorRef) ||
          (viaRole && person.groupIds.includes(p.owningGroupId)),
      )
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        domain: p.domain,
        owningGroupId: p.owningGroupId,
      }));

    return {
      canPublish:
        viaRole ||
        Boolean(governed?.assetIds.length || governed?.sourceIds.length),
      viaRole,
      groups: person.groupIds
        .map((id) => ({ id, name: names.get(`group:${id}`) ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      domains: domainRows.map((d) => d.domain),
      editableProducts,
    };
  }

  async list(filters?: {
    domain?: string;
    badge?: string;
    health?: string;
    lifecycle?: string;
    glossaryTermId?: string;
    q?: string;
  }): Promise<DataProductSummaryDto[]> {
    const where: Prisma.DataProductWhereInput = {};
    if (filters?.domain?.trim()) where.domain = filters.domain.trim();
    if (filters?.badge?.trim()) where.badge = filters.badge.trim();
    if (filters?.health?.trim()) where.healthStatus = filters.health.trim();
    if (filters?.lifecycle?.trim()) {
      where.lifecycleStatus = filters.lifecycle.trim();
    }
    if (filters?.glossaryTermId?.trim()) {
      where.glossaryTerms = {
        some: { glossaryTermId: filters.glossaryTermId.trim() },
      };
    }
    if (filters?.q?.trim()) {
      const q = filters.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { domain: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { tags: { has: q.toLowerCase() } },
      ];
    }

    const [rows, catalog] = await Promise.all([
      this.prisma.dataProduct.findMany({
        where,
        include: {
          outputPorts: {
            select: { id: true, backingAssetId: true, runtimeStatus: true },
          },
          inputPorts: {
            where: { derivationMode: 'auto_derived' },
            select: { sourceAssetId: true },
          },
          glossaryTerms: {
            include: {
              glossaryTerm: { select: { id: true, key: true, term: true } },
            },
          },
        },
        orderBy: [{ badge: 'desc' }, { updatedAt: 'desc' }],
      }),
      this.catalog.catalog(),
    ]);

    const queryableAssets = new Set(
      catalog.sources.flatMap((s) =>
        s.tables.filter((t) => t.canQuery).map((t) => t.assetId),
      ),
    );
    const names = await this.names([
      ...rows.map((r) => r.ownerUserRef),
      ...rows.map((r) => `group:${r.owningGroupId}`),
    ]);

    return rows.map((row) => {
      const uniqueInputs = new Set(
        row.inputPorts
          .map((ip) => ip.sourceAssetId)
          .filter((id): id is string => Boolean(id)),
      );
      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        domain: row.domain,
        description: row.description,
        owner: {
          ref: row.ownerUserRef,
          name: names.get(row.ownerUserRef) ?? row.ownerUserRef,
        },
        owningGroup: {
          id: row.owningGroupId,
          name: names.get(`group:${row.owningGroupId}`) ?? row.owningGroupId,
        },
        lifecycleStatus: row.lifecycleStatus,
        badge: row.badge,
        currentVersion: row.currentVersion,
        healthStatus: row.healthStatus,
        healthSummary: parseHealthSummary(
          row.healthSummary,
          row.outputPorts.length,
        ),
        sqlGatewayOpen: row.sqlGatewayOpen,
        tags: row.tags,
        outputPortCount: row.outputPorts.length,
        inputPortCount: uniqueInputs.size,
        canQuery: row.outputPorts.some((op) =>
          queryableAssets.has(op.backingAssetId),
        ),
        glossaryTerms: row.glossaryTerms.map((gt) => ({
          id: gt.glossaryTerm.id,
          key: gt.glossaryTerm.key,
          term: gt.glossaryTerm.term,
        })),
        updatedAt: row.updatedAt,
      };
    });
  }

  async getByOutputPortAssetId(
    backingAssetId: string,
  ): Promise<{ product: DataProductDto; port: DataProductOutputPortDto }> {
    const portRow = await this.prisma.dataProductOutputPort.findUnique({
      where: { backingAssetId },
      select: { id: true, dataProductId: true },
    });
    if (!portRow) {
      throw new NotFoundException(
        'No Data Product Output Port has this asset id.',
      );
    }
    const product = await this.get(portRow.dataProductId);
    const port = product.outputPorts.find((p) => p.id === portRow.id);
    if (!port) {
      throw new NotFoundException(
        'No Data Product Output Port has this asset id.',
      );
    }
    return { product, port };
  }

  async get(idOrSlug: string): Promise<DataProductDto> {
    const row = await this.prisma.dataProduct.findFirst({
      where: isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
      include: {
        outputPorts: {
          include: {
            inputPorts: true,
          },
          orderBy: { portName: 'asc' },
        },
        inputPorts: true,
        grants: { orderBy: { createdAt: 'desc' } },
        accessRequests: { orderBy: { createdAt: 'desc' } },
        versions: { orderBy: { publishedAt: 'desc' } },
        glossaryTerms: {
          include: {
            glossaryTerm: { select: { id: true, key: true, term: true } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException('No Data Product has this id.');

    const [catalog, tables] = await Promise.all([
      this.catalog.catalog(),
      this.catalog.tables(),
    ]);
    const person = this.optionalPerson();
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    const tableById = new Map(tables.tables.map((t) => [t.assetId, t]));
    const catalogTableById = new Map(
      catalog.sources.flatMap((s) =>
        s.tables.map((t) => [t.assetId, t] as const),
      ),
    );

    const floorMaps = new Map<
      string,
      Awaited<ReturnType<QueryCatalogService['datasetFloors']>>
    >();
    await Promise.all(
      row.outputPorts.map(async (op) => {
        floorMaps.set(
          op.backingAssetId,
          await this.catalog.datasetFloors(op.backingAssetId),
        );
      }),
    );

    const allRefs: string[] = [
      row.ownerUserRef,
      ...row.stewardUserRefs,
      `group:${row.owningGroupId}`,
      row.createdBy ?? '',
      ...row.outputPorts.map((op) => `group:${op.owningGroupId}`),
      ...row.grants.map((g) => `group:${g.groupId}`),
      ...row.grants.map((g) => g.grantedBy ?? ''),
      ...row.accessRequests.map((r) => r.requesterRef),
      ...row.accessRequests.map((r) => `group:${r.groupId}`),
      ...row.accessRequests.map((r) => r.decidedBy ?? ''),
      ...row.versions.map((v) => v.publishedBy ?? ''),
      ...row.inputPorts.map((ip) => ip.blockedBy ?? ''),
    ];
    const names = await this.names(allRefs);

    const outputPorts: DataProductOutputPortDto[] = [];
    const allInputPortDtos: DataProductInputPortDto[] = [];

    for (const op of row.outputPorts) {
      const floors = floorMaps.get(op.backingAssetId) ?? new Map();
      const parsedCols = parseDatasetColumns(op.columns);
      const colDtos = parsedCols.map((c) =>
        this.columnView(c, floors.get(c.name), sqlOf),
      );
      const portInputs = await this.inputViewsForPort(op.inputPorts, {
        tables: tables.tables,
        sources: tables.sources,
        groupCatalog: null,
        person,
        names,
        outputPortName: op.portName,
      });
      allInputPortDtos.push(...portInputs);

      const catTable = catalogTableById.get(op.backingAssetId);
      const maskedCount =
        catTable?.masks?.length ??
        colDtos.filter((c) => c.floor !== null).length;

      outputPorts.push({
        id: op.id,
        dataProductId: row.id,
        portName: op.portName,
        displayName: op.displayName,
        description: op.description,
        portType: op.portType,
        backingAssetId: op.backingAssetId,
        sqlName: `products.${row.slug}.${op.portName}`,
        owningGroup: {
          id: op.owningGroupId,
          name: names.get(`group:${op.owningGroupId}`) ?? op.owningGroupId,
        },
        sqlDefinition: op.sqlDefinition,
        sourceAssetId: op.sourceAssetId,
        selectedColumns: op.selectedColumns,
        revision: op.revision,
        isRequiredForHealth: op.isRequiredForHealth,
        sqlGatewayOverride: op.sqlGatewayOverride,
        runtimeStatus: op.runtimeStatus,
        unavailableWhy: op.unavailableWhy,
        canQuery: Boolean(catTable?.canQuery),
        columnCount: colDtos.length,
        maskedColumnCount: maskedCount,
        inputCount: portInputs.length,
        columns: colDtos,
        inputs: portInputs,
        sampleQueries: parseSampleQueries(op.sampleQueries),
        createdAt: op.createdAt,
        updatedAt: op.updatedAt,
      });
    }

    const certificationGate = evaluateCertificationGate({
      ownerUserRef: row.ownerUserRef,
      description: row.description,
      healthStatus: row.healthStatus,
      ports: row.outputPorts.map((op) => ({
        portName: op.portName,
        hasVerifiedLineage:
          op.inputs.length > 0 && op.inputs.every((id) => tableById.has(id)),
      })),
    });

    const canEdit = person ? await this.mayEditProduct(row, person) : false;
    const canManage = person ? await this.mayManageProduct(row, person) : false;
    const canCertify = person ? await this.can('data_product.certify') : false;

    const uniqueInputs = new Set(allInputPortDtos.map((i) => i.assetId));

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      domain: row.domain,
      description: row.description,
      intendedAudience: row.intendedAudience,
      slaMetadata: (row.slaMetadata ?? {}) as DataProductSlaMetadataDto,
      owner: {
        ref: row.ownerUserRef,
        name: names.get(row.ownerUserRef) ?? row.ownerUserRef,
      },
      stewards: row.stewardUserRefs.map((ref) => ({
        ref,
        name: names.get(ref) ?? ref,
      })),
      owningGroup: {
        id: row.owningGroupId,
        name: names.get(`group:${row.owningGroupId}`) ?? row.owningGroupId,
      },
      lifecycleStatus: row.lifecycleStatus,
      badge: row.badge,
      promotedAt: row.promotedAt,
      certifiedAt: row.certifiedAt,
      currentVersion: row.currentVersion,
      healthStatus: row.healthStatus,
      healthSummary: parseHealthSummary(row.healthSummary, outputPorts.length),
      sqlGatewayOpen: row.sqlGatewayOpen,
      tags: row.tags,
      outputPortCount: outputPorts.length,
      inputPortCount: uniqueInputs.size,
      canQuery: outputPorts.some((op) => op.canQuery),
      glossaryTerms: row.glossaryTerms.map((gt) => ({
        id: gt.glossaryTerm.id,
        key: gt.glossaryTerm.key,
        term: gt.glossaryTerm.term,
      })),
      outputPorts,
      inputPorts: allInputPortDtos,
      grants: row.grants.map((g) => ({
        id: g.id,
        group: {
          id: g.groupId,
          name: names.get(`group:${g.groupId}`) ?? g.groupId,
        },
        role: g.role,
        expiresAt: g.expiresAt,
        grantedBy: g.grantedBy
          ? { ref: g.grantedBy, name: names.get(g.grantedBy) ?? g.grantedBy }
          : null,
        createdAt: g.createdAt,
      })),
      accessRequests: row.accessRequests.map((r) => ({
        id: r.id,
        dataProductId: r.dataProductId,
        requester: {
          ref: r.requesterRef,
          name: names.get(r.requesterRef) ?? r.requesterRef,
        },
        group: {
          id: r.groupId,
          name: names.get(`group:${r.groupId}`) ?? r.groupId,
        },
        reason: r.reason,
        durationDays: r.durationDays,
        status: r.status,
        decidedBy: r.decidedBy
          ? { ref: r.decidedBy, name: names.get(r.decidedBy) ?? r.decidedBy }
          : null,
        decidedAt: r.decidedAt,
        decisionNote: r.decisionNote,
        createdAt: r.createdAt,
      })),
      versions: row.versions.map((v) => ({
        id: v.id,
        version: v.version,
        changeSummary: v.changeSummary,
        portsSnapshot: (v.portsSnapshot ?? {}) as Record<string, unknown>,
        publishedBy: v.publishedBy
          ? {
              ref: v.publishedBy,
              name: names.get(v.publishedBy) ?? v.publishedBy,
            }
          : null,
        publishedAt: v.publishedAt,
      })),
      certificationGate,
      createdBy: row.createdBy
        ? {
            ref: row.createdBy,
            name: names.get(row.createdBy) ?? row.createdBy,
          }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      canEdit,
      canManage,
      canCertify,
    };
  }

  // ── Pre-Flight Preview & Data Request Describe ──────────────────────────

  async previewPort(
    input: PreviewOutputPortDto,
  ): Promise<OutputPortPreviewDto> {
    const person = this.person();
    const portType = input.portType ?? 'live_sql';
    const groupId = input.owningGroupId?.trim() || null;

    const tables = await this.catalog.tables();
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    const problems: string[] = [];

    let inputIds: string[] = [];
    let columns: DatasetColumn[] = [];

    if (portType === 'governed_table') {
      if (!input.sourceAssetId) {
        throw new BadRequestException(
          'Select a source table for a Governed Table Output Port.',
        );
      }
      const sourceTable = tables.tables.find(
        (t) => t.assetId === input.sourceAssetId,
      );
      if (!sourceTable) {
        throw new NotFoundException('No queryable table has this asset id.');
      }
      inputIds = [sourceTable.assetId];
      columns = governedTableColumns(
        sourceTable.assetId,
        sourceTable.columns ?? [],
        input.selectedColumns,
      );
      if (!columns.length) {
        problems.push(
          'The selected source table has no recorded columns (or none matched the column projection).',
        );
      }
    } else {
      const sql = this.validateSql(input.sqlDefinition);
      const described = await this.runs.describe(sql);
      if ('error' in described) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: described.error.code,
          message: described.error.message,
        });
      }
      const resolved = await this.resolveInputTables(
        described.description.tables,
        tables.tables,
        input.existingPortId,
      );
      inputIds = resolved.inputIds;
      problems.push(...resolved.problems);
      const bySql = new Map(tables.tables.map((t) => [t.sqlName, t.assetId]));
      columns = datasetColumns(
        described.description.columns,
        described.description.lineage,
        (name) => bySql.get(name),
      );
    }

    const groupCatalog = groupId
      ? await this.resolver.catalogForGroup(groupId)
      : null;
    if (groupId && !groupCatalog) {
      problems.push(
        "The owning group is not a group of this workspace's tenant.",
      );
    }

    const inputDtos = await this.previewInputViews(inputIds, {
      tables: tables.tables,
      sources: tables.sources,
      groupCatalog: groupId ? (groupCatalog ?? emptyCatalog()) : null,
      person,
    });
    problems.push(
      ...(await this.publishProblems(inputIds, inputDtos, groupId)),
    );

    const floors = await this.catalog.floorsOf(columns, inputIds);

    let breakingChanges: SchemaBreakingChangeSummary | null = null;
    if (input.existingPortId) {
      const existing = await this.prisma.dataProductOutputPort.findUnique({
        where: { id: input.existingPortId },
        select: { columns: true },
      });
      if (existing) {
        breakingChanges = detectBreakingSchemaChanges(
          parseDatasetColumns(existing.columns),
          columns,
        );
      }
    }

    return {
      columns: columns.map((c) =>
        this.columnView(c, floors.get(c.name), sqlOf),
      ),
      inputs: inputDtos,
      untraced: columns.filter((c) => !c.traced).map((c) => c.name),
      canPublish: problems.length === 0,
      problems,
      breakingChanges,
    };
  }

  /**
   * Describe SQL under a specific routed group's principal (used by Data Requests
   * so requesters without raw table access still see lineage & strict-floor preview).
   */
  async describeForGroup(
    sqlInput: unknown,
    groupId: string,
  ): Promise<OutputPortPreviewDto> {
    const sql = this.validateSql(sqlInput);
    const person = this.person();
    const principal = await this.resolver.principalForGroup(groupId);
    if (!principal) {
      throw new BadRequestException(
        "The routed group is not a group of this workspace's tenant.",
      );
    }
    const described = await this.runs.describe(sql, { principal });
    if ('error' in described) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: described.error.code,
        message: described.error.message,
      });
    }
    const tables = await this.catalog.tables();
    const { inputIds, problems } = await this.resolveInputTables(
      described.description.tables,
      tables.tables,
    );
    const groupCatalog = await this.catalog.catalog(principal);
    const inputDtos = await this.previewInputViews(inputIds, {
      tables: tables.tables,
      sources: tables.sources,
      groupCatalog,
      person,
    });
    const bySql = new Map(tables.tables.map((t) => [t.sqlName, t.assetId]));
    const columns = datasetColumns(
      described.description.columns,
      described.description.lineage,
      (name) => bySql.get(name),
    );
    const floors = await this.catalog.floorsOf(columns, inputIds);
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));

    const missing = inputDtos.filter((i) => i.groupCanQuery === false);
    if (missing.length) {
      problems.push(
        `The routed group cannot query ${missing.map((m) => m.sqlName).join(', ')}: give it access first.`,
      );
    }
    problems.push(...rowProblems(inputDtos.filter((i) => i.groupCanQuery)));

    return {
      columns: columns.map((c) =>
        this.columnView(c, floors.get(c.name), sqlOf),
      ),
      inputs: inputDtos,
      untraced: columns.filter((c) => !c.traced).map((c) => c.name),
      canPublish: problems.length === 0,
      problems,
      breakingChanges: null,
    };
  }

  // ── Create / Update / Delete Data Product ───────────────────────────────

  async create(
    principal: Principal,
    body: CreateDataProductDto,
  ): Promise<DataProductDto> {
    const person = this.person();
    const name = this.validateDisplayName(body.name, 'Data Product name');
    const slug = this.validateSlug(body.slug?.trim() || name, 'slug');
    const domain = this.validateSlug(body.domain, 'domain');
    const description = this.validateDescription(body.description);
    const intendedAudience = (body.intendedAudience ?? '')
      .trim()
      .slice(0, 1000);
    const owningGroupId = this.validateGroupId(body.owningGroupId);
    const tags = normalizeTags(body.tags);

    if (
      await this.prisma.dataProduct.findUnique({
        where: { slug },
        select: { id: true },
      })
    ) {
      throw new ConflictException(
        `Data Product slug "products.${slug}" already exists: pick another name or slug.`,
      );
    }

    if (!person.groupIds.includes(owningGroupId)) {
      throw new ForbiddenException('Pick an owning group you belong to.');
    }

    let preparedInitial: {
      portName: string;
      displayName: string;
      description: string;
      isRequiredForHealth: boolean;
      prepared: PreparedPort;
    } | null = null;

    if (body.initialPort) {
      const portName = this.validateSlug(
        body.initialPort.portName?.trim() || 'main',
        'port name',
      );
      const prepared = await this.preparePort(
        body.initialPort,
        owningGroupId,
        person,
      );
      preparedInitial = {
        portName,
        displayName:
          body.initialPort.displayName?.trim() ||
          body.initialPort.portName?.trim() ||
          name,
        description: this.validateDescription(
          body.initialPort.description ?? description,
        ),
        isRequiredForHealth: body.initialPort.isRequiredForHealth ?? true,
        prepared,
      };
    } else if (!(await this.can('data_product.publish'))) {
      throw new ForbiddenException(
        'Creating an empty Data Product requires the Data product publisher role.',
      );
    }

    const source = await this.systemSource();
    const productId = randomUUID();
    const actorRef = this.actors.current().ref ?? person.actorRef;
    let initialBackingAssetId: string | null = null;
    let initialPortId: string | null = null;

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.create({
        data: {
          id: productId,
          slug,
          name,
          domain,
          description,
          intendedAudience,
          slaMetadata: (body.slaMetadata ?? {}) as Prisma.InputJsonValue,
          ownerUserRef: person.actorRef,
          stewardUserRefs: [],
          owningGroupId,
          lifecycleStatus: 'draft',
          badge: 'none',
          currentVersion: '1.0.0',
          healthStatus: 'healthy',
          healthSummary: {
            totalPorts: preparedInitial ? 1 : 0,
            healthyPorts: preparedInitial ? 1 : 0,
            failingQualityPorts: 0,
            blockedPorts: 0,
            unavailablePorts: 0,
            updatedAt: new Date().toISOString(),
          },
          tags,
          createdBy: actorRef,
          updatedBy: actorRef,
        },
      });

      if (body.glossaryTermIds?.length) {
        await tx.dataProductGlossaryTerm.createMany({
          data: [...new Set(body.glossaryTermIds)].map((glossaryTermId) => ({
            dataProductId: productId,
            glossaryTermId,
          })),
          skipDuplicates: true,
        });
      }

      if (preparedInitial) {
        const createdPort = await this.insertOutputPortTx(tx, {
          productId,
          slug,
          sourceId: source.id,
          portName: preparedInitial.portName,
          displayName: preparedInitial.displayName,
          description: preparedInitial.description,
          owningGroupId,
          isRequiredForHealth: preparedInitial.isRequiredForHealth,
          prepared: preparedInitial.prepared,
          person,
          actorRef,
        });
        initialBackingAssetId = createdPort.backingAssetId;
        initialPortId = createdPort.portId;
      }

      await tx.dataProductVersion.create({
        data: {
          dataProductId: productId,
          version: '1.0.0',
          changeSummary: preparedInitial
            ? `Initial release with Output Port "${preparedInitial.portName}".`
            : 'Initial Data Product created.',
          portsSnapshot: {
            outputPorts: preparedInitial
              ? [
                  {
                    id: initialPortId,
                    portName: preparedInitial.portName,
                    portType: preparedInitial.prepared.portType,
                    revision: 1,
                    columns: preparedInitial.prepared.columns,
                    inputs: preparedInitial.prepared.inputIds,
                  },
                ]
              : [],
          } as unknown as Prisma.InputJsonValue,
          odpsManifest: {},
          publishedBy: actorRef,
        },
      });
    });

    if (preparedInitial && initialBackingAssetId) {
      await this.writeLineage(
        initialBackingAssetId,
        source.id,
        preparedInitial.prepared,
      );
    }
    this.catalog.invalidate();

    // Sync unified audience grants to Output Port backing assets
    const audienceList = body.audience ?? [];
    for (const entry of audienceList) {
      await this.grantGroupInternal(principal, productId, {
        groupId: entry.groupId,
        role: entry.role ?? 'data-reader',
        expiresAt: entry.expiresAt,
      });
    }

    await this.recomputeHealth(productId);

    this.recordAudit(
      'data-products.create',
      productId,
      `products.${slug}`,
      [
        { field: 'name', to: name },
        { field: 'domain', to: domain },
        { field: 'owningGroup', to: owningGroupId },
        ...(preparedInitial
          ? [{ field: 'initialPort', to: preparedInitial.portName }]
          : []),
      ],
      preparedInitial?.prepared.inputIds ?? [],
      initialBackingAssetId ? [initialBackingAssetId] : [],
      source.id,
    );

    void this.events?.record({
      type: 'data_product.created',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: productId, name },
      data: {
        dataProductId: productId,
        slug,
        domain,
        outputPorts: preparedInitial ? [preparedInitial.portName] : [],
      },
    });

    if (preparedInitial) {
      const audienceNames = audienceList.length
        ? await this.names(audienceList.map((a) => `group:${a.groupId}`))
        : new Map<string, string>();
      await this.tellInputOwners(
        preparedInitial.prepared.inputIds,
        productId,
        name,
        `products.${slug}.${preparedInitial.portName}`,
        audienceNames,
      );
    }

    return this.get(productId);
  }

  async update(
    productId: string,
    body: UpdateDataProductDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can edit it.',
      );
    }
    if (
      body.sqlGatewayOpen !== undefined &&
      body.sqlGatewayOpen !== row.sqlGatewayOpen &&
      !(await this.mayManageProduct(row, person))
    ) {
      throw new ForbiddenException(
        'Changing SQL connection exposure requires Data Product management rights.',
      );
    }

    const updates: Prisma.DataProductUpdateInput = {
      updatedBy: this.actors.current().ref ?? person.actorRef,
    };
    const changes: AuditChange[] = [];

    if (body.name !== undefined) {
      const next = this.validateDisplayName(body.name, 'Data Product name');
      if (next !== row.name) {
        updates.name = next;
        changes.push({ field: 'name', from: row.name, to: next });
      }
    }
    if (body.domain !== undefined) {
      const next = this.validateSlug(body.domain, 'domain');
      if (next !== row.domain) {
        updates.domain = next;
        changes.push({ field: 'domain', from: row.domain, to: next });
      }
    }
    if (body.description !== undefined) {
      const next = this.validateDescription(body.description);
      if (next !== row.description) {
        updates.description = next;
        changes.push({ field: 'description', from: row.description, to: next });
      }
    }
    if (body.intendedAudience !== undefined) {
      const next = body.intendedAudience.trim().slice(0, 1000);
      updates.intendedAudience = next;
      changes.push({ field: 'intendedAudience', to: next });
    }
    if (body.slaMetadata !== undefined) {
      updates.slaMetadata = body.slaMetadata as Prisma.InputJsonValue;
      changes.push({ field: 'slaMetadata', to: 'updated' });
    }
    if (body.ownerUserRef !== undefined && body.ownerUserRef.trim()) {
      updates.ownerUserRef = body.ownerUserRef.trim();
      changes.push({
        field: 'owner',
        from: row.ownerUserRef,
        to: body.ownerUserRef.trim(),
      });
    }
    if (body.stewardUserRefs !== undefined) {
      updates.stewardUserRefs = [
        ...new Set(body.stewardUserRefs.filter(Boolean)),
      ];
      changes.push({ field: 'stewards', to: 'updated' });
    }
    if (body.owningGroupId !== undefined) {
      const next = this.validateGroupId(body.owningGroupId);
      updates.owningGroupId = next;
      changes.push({ field: 'owningGroup', from: row.owningGroupId, to: next });
    }
    if (body.tags !== undefined) {
      updates.tags = normalizeTags(body.tags);
      changes.push({ field: 'tags', to: normalizeTags(body.tags).join(', ') });
    }
    if (body.sqlGatewayOpen !== undefined) {
      updates.sqlGatewayOpen = body.sqlGatewayOpen;
      changes.push({
        field: 'sqlGatewayOpen',
        from: String(row.sqlGatewayOpen),
        to: String(body.sqlGatewayOpen),
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.update({ where: { id: row.id }, data: updates });
      if (body.glossaryTermIds !== undefined) {
        await tx.dataProductGlossaryTerm.deleteMany({
          where: { dataProductId: row.id },
        });
        if (body.glossaryTermIds.length) {
          await tx.dataProductGlossaryTerm.createMany({
            data: [...new Set(body.glossaryTermIds)].map((glossaryTermId) => ({
              dataProductId: row.id,
              glossaryTermId,
            })),
            skipDuplicates: true,
          });
        }
      }
    });

    if (
      body.sqlGatewayOpen !== undefined &&
      body.sqlGatewayOpen !== row.sqlGatewayOpen
    ) {
      await this.syncSqlGatewayExposure(row.id, body.sqlGatewayOpen);
    }

    if (changes.length) {
      this.recordAudit(
        'data-products.update',
        row.id,
        `products.${row.slug}`,
        changes,
        [],
      );
    }
    return this.get(row.id);
  }

  async remove(productId: string): Promise<{ deleted: boolean }> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayManageProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can delete it.',
      );
    }
    if (
      row.lifecycleStatus !== 'retired' &&
      (row.lifecycleStatus === 'active' || row.badge === 'certified')
    ) {
      throw new ConflictException(
        'Retire an active or certified Data Product before deleting it.',
      );
    }
    const backingAssetIds = row.outputPorts.map((op) => op.backingAssetId);
    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.delete({ where: { id: row.id } });
      if (backingAssetIds.length) {
        await tx.edge.deleteMany({
          where: { toType: 'asset', toId: { in: backingAssetIds } },
        });
        await tx.asset.deleteMany({ where: { id: { in: backingAssetIds } } });
      }
    });
    this.catalog.invalidate();
    this.recordAudit(
      'data-products.delete',
      row.id,
      `products.${row.slug}`,
      [{ field: 'deleted', to: row.name }],
      [],
    );
    return { deleted: true };
  }

  // ── Output Ports CRUD ───────────────────────────────────────────────────

  async addOutputPort(
    principal: Principal,
    productId: string,
    body: AddOutputPortDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can add Output Ports.',
      );
    }
    const portName = this.validateSlug(body.portName, 'port name');
    if (row.outputPorts.some((op) => op.portName === portName)) {
      throw new ConflictException(
        `Output Port "products.${row.slug}.${portName}" already exists.`,
      );
    }
    const owningGroupId = this.validateGroupId(
      body.owningGroupId ?? row.owningGroupId,
    );
    if (!person.groupIds.includes(owningGroupId)) {
      throw new ForbiddenException('Pick an owning group you belong to.');
    }

    const prepared = await this.preparePort(body, owningGroupId, person);
    const source = await this.systemSource();
    const actorRef = this.actors.current().ref ?? person.actorRef;

    const created = await this.prisma.$transaction(async (tx) => {
      return this.insertOutputPortTx(tx, {
        productId: row.id,
        slug: row.slug,
        sourceId: source.id,
        portName,
        displayName: body.displayName?.trim() || portName,
        description: this.validateDescription(body.description),
        owningGroupId,
        isRequiredForHealth: body.isRequiredForHealth ?? true,
        sampleQueries: body.sampleQueries ?? [],
        prepared,
        person,
        actorRef,
      });
    });

    await this.writeLineage(created.backingAssetId, source.id, prepared);
    this.catalog.invalidate();

    // Propagate all existing unified DataProductGrants to the new Output Port
    const grants = await this.prisma.dataProductGrant.findMany({
      where: { dataProductId: row.id },
    });
    for (const grant of grants) {
      await this.compileGrantToPort(principal, grant, created.backingAssetId);
    }

    // Apply SQL gateway cascade if product is opened
    if (row.sqlGatewayOpen) {
      await this.syncSqlGatewayExposure(row.id, true);
    }

    await this.recomputeHealth(row.id);

    const sqlName = `products.${row.slug}.${portName}`;
    this.recordAudit(
      'data-products.output-port.create',
      row.id,
      sqlName,
      [
        { field: 'outputPort', to: portName },
        { field: 'portType', to: prepared.portType },
        { field: 'inputs', to: prepared.inputNames.join(', ') },
      ],
      prepared.inputIds,
      [created.backingAssetId],
      source.id,
    );

    void this.events?.record({
      type: 'data_product.output_port_added',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        outputPortId: created.portId,
        portName,
        sqlName,
      },
    });

    await this.tellInputOwners(
      prepared.inputIds,
      row.id,
      row.name,
      sqlName,
      new Map(),
    );

    return this.get(row.id);
  }

  async updateOutputPort(
    productId: string,
    portId: string,
    body: UpdateOutputPortDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const port = row.outputPorts.find((op) => op.id === portId);
    if (!port) {
      throw new NotFoundException(
        'No Output Port has this id on this Data Product.',
      );
    }
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can edit Output Ports.',
      );
    }

    const nextOwningGroupId =
      body.owningGroupId === undefined
        ? port.owningGroupId
        : this.validateGroupId(body.owningGroupId);
    const nextSql =
      body.sqlDefinition === undefined
        ? port.sqlDefinition
        : this.validateSql(body.sqlDefinition);
    const nextSelectedColumns =
      body.selectedColumns === undefined
        ? port.selectedColumns
        : body.selectedColumns;

    const definitionChanged =
      nextOwningGroupId !== port.owningGroupId ||
      (port.portType === 'live_sql' && nextSql !== port.sqlDefinition) ||
      (port.portType === 'governed_table' &&
        JSON.stringify(nextSelectedColumns) !==
          JSON.stringify(port.selectedColumns));

    let prepared: PreparedPort | null = null;
    if (definitionChanged) {
      if (
        nextOwningGroupId !== port.owningGroupId &&
        !person.groupIds.includes(nextOwningGroupId)
      ) {
        throw new ForbiddenException('Pick an owning group you belong to.');
      }
      prepared = await this.preparePort(
        {
          portType: port.portType as 'live_sql' | 'governed_table',
          sqlDefinition: nextSql ?? undefined,
          sourceAssetId: port.sourceAssetId ?? undefined,
          selectedColumns: nextSelectedColumns,
        },
        nextOwningGroupId,
        person,
        port.id,
      );
    }

    const actorRef = this.actors.current().ref ?? person.actorRef;
    const nextRevision = definitionChanged ? port.revision + 1 : port.revision;

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProductOutputPort.update({
        where: { id: port.id },
        data: {
          ...(body.displayName !== undefined
            ? {
                displayName: this.validateDisplayName(
                  body.displayName,
                  'Output Port display name',
                ),
              }
            : {}),
          ...(body.description !== undefined
            ? { description: this.validateDescription(body.description) }
            : {}),
          ...(body.isRequiredForHealth !== undefined
            ? { isRequiredForHealth: body.isRequiredForHealth }
            : {}),
          ...(body.sqlGatewayOverride !== undefined
            ? { sqlGatewayOverride: body.sqlGatewayOverride }
            : {}),
          ...(body.sampleQueries !== undefined
            ? {
                sampleQueries:
                  body.sampleQueries as unknown as Prisma.InputJsonValue,
              }
            : {}),
          owningGroupId: nextOwningGroupId,
          revision: nextRevision,
          updatedBy: actorRef,
          ...(prepared
            ? {
                sqlDefinition: prepared.sqlDefinition,
                selectedColumns: prepared.selectedColumns,
                inputs: prepared.inputIds,
                columns: prepared.columns as unknown as Prisma.InputJsonValue,
                lineage: prepared.lineage as unknown as Prisma.InputJsonValue,
                unavailableAt: null,
                unavailableWhy: null,
                runtimeStatus: 'ok',
              }
            : {}),
        },
      });

      if (prepared) {
        // Reconcile auto_derived Input Ports while PRESERVING isBlocked flags on unchanged inputs!
        const existingInputs = await tx.dataProductInputPort.findMany({
          where: { outputPortId: port.id, derivationMode: 'auto_derived' },
        });
        const keepSet = new Set(prepared.inputIds);
        const removeIds = existingInputs
          .filter((ip) => !ip.sourceAssetId || !keepSet.has(ip.sourceAssetId))
          .map((ip) => ip.id);
        if (removeIds.length) {
          await tx.dataProductInputPort.deleteMany({
            where: { id: { in: removeIds } },
          });
        }
        const existingByAsset = new Set(
          existingInputs
            .map((ip) => ip.sourceAssetId)
            .filter((id): id is string => Boolean(id)),
        );
        const newInputIds = prepared.inputIds.filter(
          (inputId) => !existingByAsset.has(inputId),
        );
        const activeBlocks = await this.activeBlocksForInputs(
          tx,
          row.id,
          newInputIds,
        );
        for (const inputId of newInputIds) {
          const meta = prepared.inputKinds.get(inputId);
          const block = activeBlocks.get(inputId);
          await tx.dataProductInputPort.create({
            data: {
              dataProductId: row.id,
              outputPortId: port.id,
              inputKind: meta?.kind ?? 'catalog_asset',
              sourceAssetId: inputId,
              upstreamOutputPortId: meta?.upstreamPortId ?? null,
              derivationMode: 'auto_derived',
              ...(block
                ? {
                    isBlocked: true,
                    blockedScopeType: block.scopeType,
                    blockedScopeId: block.scopeId,
                    blockedBy: block.blockedBy,
                    blockedAt: block.blockedAt,
                    blockedReason: block.reason,
                  }
                : {}),
            },
          });
        }

        await tx.asset.update({
          where: { id: port.backingAssetId },
          data: {
            checksum: checksum(
              prepared.sqlDefinition ??
                `${prepared.sourceAssetId}:${prepared.selectedColumns.join(',')}`,
            ),
            status: 'UPDATED',
            metadata: this.outputPortAssetMetadata({
              productId: row.id,
              slug: row.slug,
              portId: port.id,
              backingAssetId: port.backingAssetId,
              portName: port.portName,
              portType: prepared.portType,
              columns: prepared.columns,
            }),
          },
        });
      }
    });

    const source = await this.systemSource();
    if (prepared) {
      await this.writeLineage(port.backingAssetId, source.id, prepared);
      this.catalog.invalidate();
      const added = prepared.inputIds.filter((id) => !port.inputs.includes(id));
      if (added.length) {
        await this.tellInputOwners(
          added,
          row.id,
          row.name,
          `products.${row.slug}.${port.portName}`,
          new Map(),
        );
      }
    }

    if (body.sqlGatewayOverride !== undefined) {
      await this.syncSqlGatewayExposure(row.id, row.sqlGatewayOpen);
    }

    await this.recomputeHealth(row.id);

    const sqlName = `products.${row.slug}.${port.portName}`;
    this.recordAudit(
      'data-products.output-port.update',
      row.id,
      sqlName,
      [
        {
          field: 'revision',
          from: String(port.revision),
          to: String(nextRevision),
        },
      ],
      prepared?.inputIds ?? port.inputs,
      [port.backingAssetId],
      source.id,
    );

    void this.events?.record({
      type: 'data_product.output_port_updated',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        outputPortId: port.id,
        portName: port.portName,
        revision: nextRevision,
      },
    });

    return this.get(row.id);
  }

  async removeOutputPort(
    productId: string,
    portId: string,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const port = row.outputPorts.find((op) => op.id === portId);
    if (!port) {
      throw new NotFoundException(
        'No Output Port has this id on this Data Product.',
      );
    }
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can remove Output Ports.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.dataProductOutputPort.delete({ where: { id: port.id } });
      await tx.edge.deleteMany({
        where: { toType: 'asset', toId: port.backingAssetId },
      });
      await tx.asset.delete({ where: { id: port.backingAssetId } });
    });
    this.catalog.invalidate();
    await this.recomputeHealth(row.id);
    this.recordAudit(
      'data-products.output-port.delete',
      row.id,
      `products.${row.slug}.${port.portName}`,
      [{ field: 'removedPort', to: port.portName }],
      [],
    );
    return this.get(row.id);
  }

  // ── Versioning & Lifecycle / Certification Gate ─────────────────────────

  async publishVersion(
    productId: string,
    body: PublishDataProductVersionDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can publish versions.',
      );
    }
    const nextVersion = bumpSemver(row.currentVersion, body.bump ?? 'minor');
    const odps = await this.exportOdps(row.id, nextVersion);
    const actorRef = this.actors.current().ref ?? person.actorRef;

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProductVersion.create({
        data: {
          dataProductId: row.id,
          version: nextVersion,
          changeSummary: (body.changeSummary ?? '').trim().slice(0, 2000),
          portsSnapshot: {
            outputPorts: row.outputPorts.map((op) => ({
              id: op.id,
              portName: op.portName,
              portType: op.portType,
              revision: op.revision,
              columns: op.columns,
              inputs: op.inputs,
            })),
          },
          odpsManifest: odps.manifest as unknown as Prisma.InputJsonValue,
          publishedBy: actorRef,
        },
      });
      await tx.dataProduct.update({
        where: { id: row.id },
        data: { currentVersion: nextVersion, updatedBy: actorRef },
      });
    });

    this.recordAudit(
      'data-products.version.publish',
      row.id,
      `products.${row.slug}`,
      [{ field: 'version', from: row.currentVersion, to: nextVersion }],
      [],
    );
    void this.events?.record({
      type: 'data_product.version_published',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        version: nextVersion,
        changeSummary: body.changeSummary ?? '',
      },
    });
    return this.get(row.id);
  }

  async transitionLifecycle(
    productId: string,
    body: TransitionDataProductLifecycleDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    const actorRef = this.actors.current().ref ?? person.actorRef;

    const nextLifecycle = (body.lifecycleStatus ??
      row.lifecycleStatus) as DataProductLifecycleStatus;
    const nextBadge = (
      nextLifecycle === 'retired' && body.badge === undefined
        ? 'none'
        : (body.badge ?? row.badge)
    ) as DataProductBadge;

    if (nextBadge === 'certified' && row.badge !== 'certified') {
      if (!(await this.can('data_product.certify'))) {
        throw new ForbiddenException(
          'Certifying a Data Product requires the data_product.certify capability.',
        );
      }
      await this.recomputeHealth(row.id);
      const refreshed = await this.get(row.id);
      if (!refreshed.certificationGate.passed) {
        const failed = refreshed.certificationGate.checks
          .filter((c) => !c.passed)
          .map((c) => c.message);
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: 'CERTIFICATION_GATE_FAILED',
          message: `Certification Gate failed: ${failed.join(' ')}`,
          checks: refreshed.certificationGate.checks,
        });
      }
    } else if (
      nextLifecycle !== row.lifecycleStatus ||
      nextBadge !== row.badge
    ) {
      if (!(await this.mayManageProduct(row, person))) {
        throw new ForbiddenException(
          'Only the Data Product owner, a steward, or a workspace manager can change lifecycle or badge.',
        );
      }
    }

    if (nextBadge === 'promoted' && row.outputPorts.length === 0) {
      throw new BadRequestException(
        'Add at least one Output Port before promoting a Data Product.',
      );
    }

    const effectiveLifecycle: DataProductLifecycleStatus =
      nextBadge === 'certified' && nextLifecycle === 'draft'
        ? 'active'
        : nextLifecycle;

    const govStatus = effectiveLifecycle.toUpperCase() as
      'DRAFT' | 'ACTIVE' | 'DEPRECATED' | 'RETIRED';

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.update({
        where: { id: row.id },
        data: {
          lifecycleStatus: effectiveLifecycle,
          badge: nextBadge,
          updatedBy: actorRef,
          ...(nextBadge === 'promoted' && !row.promotedAt
            ? { promotedAt: new Date(), promotedBy: actorRef }
            : {}),
          ...(nextBadge === 'none'
            ? {
                promotedAt: null,
                promotedBy: null,
                certifiedAt: null,
                certifiedBy: null,
              }
            : {}),
          ...(nextBadge === 'certified' && !row.certifiedAt
            ? { certifiedAt: new Date(), certifiedBy: actorRef }
            : {}),
        },
      });
      for (const op of row.outputPorts) {
        await tx.assetGovernance.upsert({
          where: { assetId: op.backingAssetId },
          create: {
            assetId: op.backingAssetId,
            status: govStatus,
            description: op.description || row.description || null,
            updatedBy: actorRef,
            ...(nextBadge === 'certified'
              ? { certifiedAt: new Date(), certifiedBy: actorRef }
              : {}),
          },
          update: {
            status: govStatus,
            updatedBy: actorRef,
            ...(nextBadge === 'certified'
              ? { certifiedAt: new Date(), certifiedBy: actorRef }
              : {}),
          },
        });
      }
    });

    await this.recomputeHealth(row.id);

    this.recordAudit(
      nextBadge === 'certified' && row.badge !== 'certified'
        ? 'data-products.certify'
        : effectiveLifecycle === 'retired' && row.lifecycleStatus !== 'retired'
          ? 'data-products.retire'
          : 'data-products.lifecycle',
      row.id,
      `products.${row.slug}`,
      [
        {
          field: 'lifecycleStatus',
          from: row.lifecycleStatus,
          to: effectiveLifecycle,
        },
        { field: 'badge', from: row.badge, to: nextBadge },
      ],
      [],
    );

    if (nextBadge === 'certified' && row.badge !== 'certified') {
      void this.events?.record({
        type: 'data_product.certified',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: {
          dataProductId: row.id,
          slug: row.slug,
          version: row.currentVersion,
        },
      });
    } else if (
      effectiveLifecycle === 'retired' &&
      row.lifecycleStatus !== 'retired'
    ) {
      void this.events?.record({
        type: 'data_product.retired',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: { dataProductId: row.id, slug: row.slug },
      });
    }

    return this.get(row.id);
  }

  // ── Unified Consumption Grants & Access Requests ────────────────────────

  async addGrant(
    principal: Principal,
    productId: string,
    body: CreateDataProductGrantDto,
  ): Promise<DataProductGrantDto[]> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayManageProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can grant access.',
      );
    }
    await this.grantGroupInternal(principal, row.id, body);
    void this.events?.record({
      type: 'data_product.access_granted',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        groupId: body.groupId,
        role: body.role ?? 'data-reader',
        expiresAt: body.expiresAt ?? null,
      },
    });
    return (await this.get(row.id)).grants;
  }

  async removeGrant(
    principal: Principal,
    productId: string,
    grantId: string,
  ): Promise<DataProductGrantDto[]> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayManageProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can revoke access.',
      );
    }
    const grant = await this.prisma.dataProductGrant.findFirst({
      where: { id: grantId, dataProductId: row.id },
    });
    if (!grant) throw new NotFoundException('No grant has this id.');
    await this.prisma.dataProductGrant.delete({ where: { id: grant.id } });

    // Revoke compiled IAM grants on all Output Port backing assets
    const wsId = this.workspaceId();
    const portScopes = new Set(
      row.outputPorts.map((op) => resourceScopeId(wsId, op.backingAssetId)),
    );
    try {
      const wsGrants = await this.access.workspaceGrants(principal, wsId);
      for (const g of wsGrants) {
        if (
          g.scopeType === 'asset' &&
          portScopes.has(g.scopeId) &&
          g.subjectType === 'group' &&
          g.subjectId === grant.groupId &&
          g.roleKey === grant.role
        ) {
          await this.access.removeGrant(principal, g.id, wsId);
        }
      }
    } catch (error) {
      this.logger.warn(
        `Could not remove compiled IAM grant for group ${grant.groupId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    this.recordAudit(
      'data-products.grant.remove',
      row.id,
      `products.${row.slug}`,
      [{ field: 'revokedGroup', from: grant.groupId, to: null }],
      [],
    );
    return (await this.get(row.id)).grants;
  }

  async requestAccess(
    productId: string,
    body: CreateDataProductAccessRequestDto,
  ): Promise<DataProductAccessRequestDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!person.groupIds.includes(body.groupId)) {
      throw new ForbiddenException(
        'You can only request access for a group you belong to.',
      );
    }
    const reason = body.reason.trim();
    if (!reason) {
      throw new BadRequestException('Provide a brief business reason.');
    }
    const durationDays = body.durationDays ?? 90;
    const req = await this.prisma.dataProductAccessRequest.create({
      data: {
        dataProductId: row.id,
        requesterRef: person.actorRef,
        groupId: body.groupId,
        reason,
        durationDays,
        status: 'PENDING',
      },
    });
    const names = await this.names([person.actorRef, `group:${body.groupId}`]);
    await this.notifier.dataProductAccessRequested({
      dataProductId: row.id,
      dataProductName: row.name,
      requesterRef: person.actorRef,
      requesterName: names.get(person.actorRef) ?? person.actorRef,
      groupName: names.get(`group:${body.groupId}`) ?? body.groupId,
      reason,
      ownerRefs: [row.ownerUserRef, ...row.stewardUserRefs],
    });
    void this.events?.record({
      type: 'data_product.access_requested',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        requestId: req.id,
        groupId: body.groupId,
        durationDays,
      },
    });
    return {
      id: req.id,
      dataProductId: req.dataProductId,
      requester: {
        ref: req.requesterRef,
        name: names.get(req.requesterRef) ?? req.requesterRef,
      },
      group: {
        id: req.groupId,
        name: names.get(`group:${req.groupId}`) ?? req.groupId,
      },
      reason: req.reason,
      durationDays: req.durationDays,
      status: req.status,
      decidedBy: null,
      decidedAt: null,
      decisionNote: null,
      createdAt: req.createdAt,
    };
  }

  async decideAccessRequest(
    principal: Principal,
    productId: string,
    requestId: string,
    body: DecideDataProductAccessRequestDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayManageProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can decide access requests.',
      );
    }
    const req = await this.prisma.dataProductAccessRequest.findFirst({
      where: { id: requestId, dataProductId: row.id },
    });
    if (!req) throw new NotFoundException('No access request has this id.');
    if (req.status !== 'PENDING') {
      throw new ConflictException(
        'This access request has already been decided.',
      );
    }

    const approved = body.decision === 'approve';
    const actorRef = this.actors.current().ref ?? person.actorRef;
    const durationDays = body.durationDays ?? req.durationDays;
    const expiresAt = approved
      ? new Date(Date.now() + durationDays * 86_400_000)
      : null;

    let grantId: string | null = null;
    if (approved) {
      grantId = await this.grantGroupInternal(principal, row.id, {
        groupId: req.groupId,
        role: 'data-reader',
        expiresAt: expiresAt?.toISOString(),
      });
    }

    await this.prisma.dataProductAccessRequest.update({
      where: { id: req.id },
      data: {
        status: approved ? 'APPROVED' : 'DENIED',
        decidedBy: actorRef,
        decidedAt: new Date(),
        decisionNote: body.note?.trim() || null,
        grantId,
        grantExpiresAt: expiresAt,
      },
    });

    const names = await this.names([`group:${req.groupId}`]);
    await this.notifier.dataProductAccessDecided({
      dataProductId: row.id,
      dataProductName: row.name,
      requesterRef: req.requesterRef,
      groupName: names.get(`group:${req.groupId}`) ?? req.groupId,
      approved,
      note: body.note?.trim() || null,
      deciderRef: actorRef,
    });

    return this.get(row.id);
  }

  // ── Upstream Owner Sovereignty (Uses & Block / Unblock) ─────────────────

  async usesOf(
    scopeType: unknown,
    scopeId: unknown,
  ): Promise<ConsumingDataProductUseDto[]> {
    const target = await this.inputTarget(scopeType, scopeId);
    const assetIds =
      target.scopeType === 'asset'
        ? [target.id]
        : (
            await this.prisma.asset.findMany({
              where: { sourceId: target.id },
              select: { id: true },
            })
          ).map((a) => a.id);
    if (!assetIds.length) return [];

    const inputPorts = await this.prisma.dataProductInputPort.findMany({
      where: {
        sourceAssetId: { in: assetIds },
        outputPortId: { not: null },
      },
      include: {
        dataProduct: {
          select: {
            id: true,
            name: true,
            slug: true,
            ownerUserRef: true,
            owningGroupId: true,
          },
        },
        outputPort: {
          select: {
            id: true,
            portName: true,
            backingAssetId: true,
            owningGroupId: true,
          },
        },
      },
      orderBy: [{ dataProduct: { name: 'asc' } }],
    });
    if (!inputPorts.length) return [];

    const canBlock = await this.mayBlock(target);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const backingAssetIds = [
      ...new Set(
        inputPorts
          .map((ip) => ip.outputPort?.backingAssetId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const reads = backingAssetIds.length
      ? await this.prisma.auditEvent
          .findMany({
            where: {
              operation: { startsWith: 'query-runs.' },
              occurredAt: { gte: since },
              entityId: { in: assetIds },
              resources: {
                hasSome: backingAssetIds.map((id) => outputPortResource(id)),
              },
            },
            select: { resources: true },
            take: 50_000,
          })
          .catch(() => [])
      : [];

    const readsOf = new Map<string, number>();
    for (const read of reads) {
      for (const r of read.resources) {
        if (r.startsWith('output_port:')) {
          const id = r.slice('output_port:'.length);
          readsOf.set(id, (readsOf.get(id) ?? 0) + 1);
        }
      }
    }

    const names = await this.names([
      ...inputPorts.map((ip) => ip.dataProduct.ownerUserRef),
      ...inputPorts.map(
        (ip) =>
          `group:${ip.outputPort?.owningGroupId ?? ip.dataProduct.owningGroupId}`,
      ),
      ...inputPorts.map((ip) => ip.blockedBy ?? ''),
    ]);

    // Deduplicate per (outputPortId) when viewing at source level
    const seenPort = new Set<string>();
    const out: ConsumingDataProductUseDto[] = [];
    for (const ip of inputPorts) {
      if (!ip.outputPort) continue;
      if (target.scopeType === 'source' && seenPort.has(ip.outputPort.id)) {
        continue;
      }
      seenPort.add(ip.outputPort.id);
      const groupId =
        ip.outputPort.owningGroupId || ip.dataProduct.owningGroupId;
      out.push({
        dataProductId: ip.dataProduct.id,
        dataProductName: ip.dataProduct.name,
        dataProductSlug: ip.dataProduct.slug,
        outputPortId: ip.outputPort.id,
        outputPortName: ip.outputPort.portName,
        backingAssetId: ip.outputPort.backingAssetId,
        sqlName: `products.${ip.dataProduct.slug}.${ip.outputPort.portName}`,
        inputPortId: ip.id,
        owner: {
          ref: ip.dataProduct.ownerUserRef,
          name:
            names.get(ip.dataProduct.ownerUserRef) ??
            ip.dataProduct.ownerUserRef,
        },
        owningGroup: {
          id: groupId,
          name: names.get(`group:${groupId}`) ?? groupId,
        },
        blocked: ip.isBlocked,
        blockedReason: ip.blockedReason,
        blockedBy: ip.blockedBy
          ? { ref: ip.blockedBy, name: names.get(ip.blockedBy) ?? ip.blockedBy }
          : null,
        blockedAt: ip.blockedAt,
        reads30d: readsOf.get(ip.outputPort.backingAssetId) ?? 0,
        canBlock,
      });
    }
    return out;
  }

  async blockInput(
    productId: string,
    body: BlockDataProductInputDto,
  ): Promise<ConsumingDataProductUseDto[]> {
    const row = await this.findProductOrThrow(productId);
    const target = await this.inputTarget(body.scopeType, body.scopeId);
    if (!(await this.mayBlock(target))) {
      throw new ForbiddenException(
        'Only the owners and stewards of this table (or its source) can block a consuming Data Product.',
      );
    }

    const assetIds =
      target.scopeType === 'asset'
        ? [target.id]
        : (
            await this.prisma.asset.findMany({
              where: { sourceId: target.id },
              select: { id: true },
            })
          ).map((a) => a.id);

    const matching = await this.prisma.dataProductInputPort.findMany({
      where: {
        dataProductId: row.id,
        sourceAssetId: { in: assetIds },
      },
      include: {
        outputPort: { select: { portName: true, backingAssetId: true } },
      },
    });
    if (!matching.length) {
      throw new BadRequestException(
        `${row.name} does not read ${target.name}.`,
      );
    }

    const actorRef = this.actors.current().ref ?? null;
    const reason = body.reason?.trim().slice(0, 2000) || null;
    const blockedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const existingBlock = await tx.dataProductBlock.findFirst({
        where: {
          dataProductId: row.id,
          scopeType: target.scopeType,
          scopeId: target.id,
          liftedAt: null,
        },
        select: { id: true },
      });
      if (existingBlock) {
        await tx.dataProductBlock.update({
          where: { id: existingBlock.id },
          data: { blockedBy: actorRef, blockedAt, reason },
        });
      } else {
        await tx.dataProductBlock.create({
          data: {
            dataProductId: row.id,
            scopeType: target.scopeType,
            scopeId: target.id,
            blockedBy: actorRef,
            blockedAt,
            reason,
          },
        });
      }
      await tx.dataProductInputPort.updateMany({
        where: { id: { in: matching.map((m) => m.id) } },
        data: {
          isBlocked: true,
          blockedScopeType: target.scopeType,
          blockedScopeId: target.id,
          blockedBy: actorRef,
          blockedAt,
          blockedReason: reason,
        },
      });
    });

    await this.recomputeHealth(row.id);

    const sqlName = matching[0]?.outputPort
      ? `products.${row.slug}.${matching[0].outputPort.portName}`
      : `products.${row.slug}`;

    this.recordAudit(
      'data-products.block',
      row.id,
      sqlName,
      [
        { field: 'blockedBy', to: target.name },
        ...(reason ? [{ field: 'reason', to: reason }] : []),
      ],
      target.scopeType === 'asset' ? [target.id] : [],
      matching
        .map((m) => m.outputPort?.backingAssetId)
        .filter((id): id is string => Boolean(id)),
      target.scopeType === 'source' ? target.id : target.sourceId,
    );

    void this.events?.record({
      type: 'data_product.input_blocked',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        scopeType: target.scopeType,
        scopeId: target.id,
        inputName: target.name,
        reason,
      },
    });

    await this.notifier.dataProductBlocked({
      dataProductId: row.id,
      dataProductName: row.name,
      outputPortSqlName: sqlName,
      inputName: target.name,
      ownerRefs: [row.ownerUserRef, ...row.stewardUserRefs],
      blocked: true,
      reason,
      actorRef,
    });

    return this.usesOf(target.scopeType, target.id);
  }

  async unblockInput(
    productId: string,
    inputPortId: string,
  ): Promise<ConsumingDataProductUseDto[]> {
    const row = await this.findProductOrThrow(productId);
    const ip = await this.prisma.dataProductInputPort.findFirst({
      where: { id: inputPortId, dataProductId: row.id, isBlocked: true },
      include: {
        outputPort: { select: { portName: true, backingAssetId: true } },
      },
    });
    if (!ip) throw new NotFoundException('No active block on this Input Port.');

    const scopeType = ip.blockedScopeType === 'source' ? 'source' : 'asset';
    const scopeId = ip.blockedScopeId ?? ip.sourceAssetId;
    if (!scopeId) {
      throw new BadRequestException('Cannot resolve blocked target.');
    }
    const target = await this.inputTarget(scopeType, scopeId);
    if (!(await this.mayBlock(target))) {
      throw new ForbiddenException(
        'Only the owners and stewards of this table (or its source) can lift its block.',
      );
    }

    const actorRef = this.actors.current().ref ?? null;
    const liftedAt = new Date();
    const affectedAssetIds =
      scopeType === 'source'
        ? (
            await this.prisma.asset.findMany({
              where: { sourceId: target.id },
              select: { id: true },
            })
          ).map((a) => a.id)
        : [target.id];

    await this.prisma.$transaction(async (tx) => {
      await tx.dataProductBlock.updateMany({
        where: {
          dataProductId: row.id,
          scopeType,
          scopeId: target.id,
          liftedAt: null,
        },
        data: {
          liftedBy: actorRef,
          liftedAt,
        },
      });

      const affectedPorts = await tx.dataProductInputPort.findMany({
        where: {
          dataProductId: row.id,
          OR: [
            { id: ip.id },
            ...(affectedAssetIds.length
              ? [{ sourceAssetId: { in: affectedAssetIds } }]
              : []),
            { blockedScopeType: scopeType, blockedScopeId: target.id },
          ],
        },
        select: { id: true, sourceAssetId: true },
      });

      const remaining = await this.activeBlocksForInputs(
        tx,
        row.id,
        affectedPorts
          .map((p) => p.sourceAssetId)
          .filter((id): id is string => Boolean(id)),
      );

      for (const portRow of affectedPorts) {
        const stillBlocked = portRow.sourceAssetId
          ? remaining.get(portRow.sourceAssetId)
          : undefined;
        await tx.dataProductInputPort.update({
          where: { id: portRow.id },
          data: stillBlocked
            ? {
                isBlocked: true,
                blockedScopeType: stillBlocked.scopeType,
                blockedScopeId: stillBlocked.scopeId,
                blockedBy: stillBlocked.blockedBy,
                blockedAt: stillBlocked.blockedAt,
                blockedReason: stillBlocked.reason,
              }
            : {
                isBlocked: false,
                blockedScopeType: null,
                blockedScopeId: null,
                blockedBy: null,
                blockedAt: null,
                blockedReason: null,
              },
        });
      }
    });

    await this.recomputeHealth(row.id);

    const sqlName = ip.outputPort
      ? `products.${row.slug}.${ip.outputPort.portName}`
      : `products.${row.slug}`;

    this.recordAudit(
      'data-products.unblock',
      row.id,
      sqlName,
      [{ field: 'blockedBy', from: target.name, to: null }],
      scopeType === 'asset' ? [target.id] : [],
      ip.outputPort?.backingAssetId ? [ip.outputPort.backingAssetId] : [],
      scopeType === 'source' ? target.id : target.sourceId,
    );

    void this.events?.record({
      type: 'data_product.input_unblocked',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: {
        dataProductId: row.id,
        inputPortId: ip.id,
        inputName: target.name,
      },
    });

    await this.notifier.dataProductBlocked({
      dataProductId: row.id,
      dataProductName: row.name,
      outputPortSqlName: sqlName,
      inputName: target.name,
      ownerRefs: [row.ownerUserRef, ...row.stewardUserRefs],
      blocked: false,
      reason: null,
      actorRef: this.actors.current().ref ?? null,
    });

    return this.usesOf(target.scopeType, target.id);
  }

  // ── Bitol ODPS v1.0 ↔ ODCS Export & Import ──────────────────────────────

  async exportOdps(
    productId: string,
    versionOverride?: string,
  ): Promise<OdpsExportDto> {
    const product = await this.get(productId);
    const tables = await this.catalog.tables();
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));

    const seenInputs = new Map<
      string,
      { id: string; name: string; inputKind: string; sourceAssetId: string }
    >();
    for (const ip of product.inputPorts) {
      if (!seenInputs.has(ip.assetId)) {
        seenInputs.set(ip.assetId, {
          id: ip.id ?? ip.assetId,
          name: ip.sqlName,
          inputKind: ip.inputKind,
          sourceAssetId: ip.assetId,
        });
      }
    }

    const manifest = buildOdpsManifest({
      id: product.id,
      slug: product.slug,
      name: product.name,
      domain: product.domain,
      lifecycleStatus: product.lifecycleStatus,
      badge: product.badge,
      healthStatus: product.healthStatus,
      version: versionOverride ?? product.currentVersion,
      description: product.description,
      intendedAudience: product.intendedAudience,
      slaMetadata: product.slaMetadata as Record<string, unknown>,
      tags: product.tags,
      ownerName: product.owner.name,
      stewardNames: product.stewards.map((s) => s.name),
      inputPorts: [...seenInputs.values()],
      outputPorts: product.outputPorts.map((op) => ({
        id: op.id,
        portName: op.portName,
        displayName: op.displayName,
        description: op.description,
        portType: op.portType,
        revision: op.revision,
        backingAssetId: op.backingAssetId,
        sqlDefinition: op.sqlDefinition,
        sourceAssetSqlName: op.sourceAssetId
          ? (sqlOf.get(op.sourceAssetId) ?? null)
          : null,
        selectedColumns: op.selectedColumns,
      })),
    });

    return {
      yaml: serializeOdpsYaml(manifest),
      manifest: manifest as unknown as Record<string, unknown>,
    };
  }

  async importOdps(
    principal: Principal,
    body: ImportOdpsDto,
  ): Promise<ImportOdpsResultDto> {
    const person = this.person();
    if (!(await this.can('data_product.publish'))) {
      throw new ForbiddenException(
        'Importing an ODPS manifest requires the data_product.publish capability.',
      );
    }
    const owningGroupId = this.validateGroupId(body.owningGroupId);
    if (!person.groupIds.includes(owningGroupId)) {
      throw new ForbiddenException('Pick an owning group you belong to.');
    }

    let parsed;
    try {
      parsed = parseOdpsYaml(body.yaml);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : String(err),
      );
    }

    const slug = this.validateSlug(parsed.slug || parsed.name, 'slug');
    const domain = this.validateSlug(parsed.domain, 'domain');
    const dryRun = body.dryRun !== false;
    const problems: string[] = [];
    const warnings = [...parsed.warnings];

    const existing = await this.prisma.dataProduct.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing) {
      problems.push(`Data Product slug "products.${slug}" already exists.`);
    }

    const tables = await this.catalog.tables();
    const assetBySql = new Map(
      tables.tables.map((t) => [t.sqlName, t.assetId]),
    );

    const resolvedPorts: AddOutputPortDto[] = [];
    for (const op of parsed.outputPorts) {
      if (op.portType === 'governed_table') {
        const assetId = op.sourceAssetSqlName
          ? assetBySql.get(op.sourceAssetSqlName.toLowerCase())
          : undefined;
        if (!assetId) {
          problems.push(
            `Output Port "${op.portName}": could not resolve source table "${op.sourceAssetSqlName ?? ''}".`,
          );
          continue;
        }
        const preview = await this.previewPort({
          portType: 'governed_table',
          sourceAssetId: assetId,
          selectedColumns: op.selectedColumns,
          owningGroupId,
        });
        if (!preview.canPublish) {
          problems.push(
            ...preview.problems.map((p) => `Port "${op.portName}": ${p}`),
          );
          continue;
        }
        resolvedPorts.push({
          portName: op.portName,
          displayName: op.displayName,
          description: op.description,
          portType: 'governed_table',
          sourceAssetId: assetId,
          selectedColumns: op.selectedColumns,
          owningGroupId,
        });
      } else {
        if (!op.sqlDefinition) {
          warnings.push(
            `Output Port "${op.portName}" has no classifyre.sqlDefinition property; skipped.`,
          );
          continue;
        }
        try {
          const preview = await this.previewPort({
            portType: 'live_sql',
            sqlDefinition: op.sqlDefinition,
            owningGroupId,
          });
          if (!preview.canPublish) {
            problems.push(
              ...preview.problems.map((p) => `Port "${op.portName}": ${p}`),
            );
            continue;
          }
          resolvedPorts.push({
            portName: op.portName,
            displayName: op.displayName,
            description: op.description,
            portType: 'live_sql',
            sqlDefinition: op.sqlDefinition,
            owningGroupId,
          });
        } catch (err) {
          problems.push(
            `Port "${op.portName}": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    if (dryRun || problems.length > 0) {
      return {
        dryRun,
        valid: problems.length === 0,
        name: parsed.name,
        slug,
        domain,
        warnings,
        problems,
        portCount: resolvedPorts.length,
        product: null,
      };
    }

    const [firstPort, ...restPorts] = resolvedPorts;
    const created = await this.create(principal, {
      name: parsed.name,
      slug,
      domain,
      description: parsed.description,
      intendedAudience: parsed.intendedAudience,
      owningGroupId,
      tags: parsed.tags,
      slaMetadata: parsed.supportChannel
        ? { supportChannel: parsed.supportChannel }
        : undefined,
      initialPort: firstPort,
    });
    for (const extra of restPorts) {
      await this.addOutputPort(principal, created.id, extra);
    }
    const finalProduct = await this.get(created.id);
    return {
      dryRun: false,
      valid: true,
      name: finalProduct.name,
      slug: finalProduct.slug,
      domain: finalProduct.domain,
      warnings,
      problems: [],
      portCount: finalProduct.outputPorts.length,
      product: finalProduct,
    };
  }

  // ── Health Rollup Computation ───────────────────────────────────────────

  async recomputeHealth(productId: string): Promise<void> {
    const product = await this.prisma.dataProduct.findUnique({
      where: { id: productId },
      include: {
        blocks: { where: { liftedAt: null } },
        outputPorts: {
          include: {
            inputPorts: {
              where: { derivationMode: 'auto_derived' },
              include: { sourceAsset: { select: { sourceId: true } } },
            },
          },
        },
      },
    });
    if (!product) return;

    const activeBlocks = product.blocks ?? [];
    const blockedAssetIds = new Set(
      activeBlocks.filter((b) => b.scopeType === 'asset').map((b) => b.scopeId),
    );
    const blockedSourceIds = new Set(
      activeBlocks
        .filter((b) => b.scopeType === 'source')
        .map((b) => b.scopeId),
    );

    const backingIds = product.outputPorts.map((op) => op.backingAssetId);
    const [failingQualityAssets, existingInputAssets] = await Promise.all([
      backingIds.length
        ? this.prisma.finding.findMany({
            where: {
              assetId: { in: backingIds },
              detectorType: DetectorType.QUALITY,
              status: FindingStatus.OPEN,
            },
            distinct: ['assetId'],
            select: { assetId: true },
          })
        : Promise.resolve([]),
      product.outputPorts.flatMap((op) => op.inputs).length
        ? this.prisma.asset.findMany({
            where: {
              id: {
                in: [
                  ...new Set(product.outputPorts.flatMap((op) => op.inputs)),
                ],
              },
              status: { not: 'DELETED' },
            },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);

    const failingSet = new Set(failingQualityAssets.map((f) => f.assetId));
    const existingSet = new Set(existingInputAssets.map((a) => a.id));

    const computed = computeProductHealth({
      lifecycleStatus: product.lifecycleStatus,
      ports: product.outputPorts.map((op) => ({
        id: op.id,
        isRequiredForHealth: op.isRequiredForHealth,
        hasBlockedInput:
          op.inputPorts.some(
            (ip) =>
              ip.isBlocked ||
              (ip.sourceAssetId
                ? blockedAssetIds.has(ip.sourceAssetId)
                : false) ||
              (ip.sourceAsset?.sourceId
                ? blockedSourceIds.has(ip.sourceAsset.sourceId)
                : false),
          ) || op.inputs.some((id) => blockedAssetIds.has(id)),
        hasUnavailableInput:
          Boolean(op.unavailableAt) ||
          op.inputPorts.some((ip) => !ip.owningGroupHasAccess),
        hasFailingQuality: failingSet.has(op.backingAssetId),
        hasMissingSource:
          op.inputs.length > 0 && op.inputs.some((id) => !existingSet.has(id)),
      })),
    });

    const previousHealth = product.healthStatus;
    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.update({
        where: { id: product.id },
        data: {
          healthStatus: computed.healthStatus,
          healthSummary:
            computed.healthSummary as unknown as Prisma.InputJsonValue,
        },
      });
      for (const [portId, runtimeStatus] of computed.portStatuses) {
        await tx.dataProductOutputPort.update({
          where: { id: portId },
          data: { runtimeStatus },
        });
      }
    });

    if (previousHealth !== computed.healthStatus) {
      void this.events?.record({
        type: 'data_product.health_changed',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: product.id, name: product.name },
        data: {
          dataProductId: product.id,
          slug: product.slug,
          from: previousHealth,
          to: computed.healthStatus,
          summary: computed.healthSummary,
        },
      });
    }
  }

  /**
   * Recompute health for every Data Product owning any of the given Output Port
   * backing Assets (triggered when ODCS quality runs finish or rules change).
   */
  async recomputeHealthForBackingAssets(
    backingAssetIds: readonly string[],
  ): Promise<void> {
    if (!backingAssetIds.length) return;
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: { backingAssetId: { in: [...new Set(backingAssetIds)] } },
      select: { dataProductId: true },
    });
    const productIds = [...new Set(ports.map((p) => p.dataProductId))];
    for (const productId of productIds) {
      await this.recomputeHealth(productId);
    }
  }

  /**
   * Re-verify owning-group read access across all Output Ports owned by
   * `groupId` (triggered whenever a group IAM grant is added or removed) and
   * recompute affected Data Product health rollups.
   */
  async reconcileOwningGroupAccess(groupId: string): Promise<void> {
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: { owningGroupId: groupId },
      include: {
        inputPorts: { where: { derivationMode: 'auto_derived' } },
      },
    });
    if (!ports.length) return;

    const catalog = await this.resolver.catalogForGroup(groupId);
    const queryable = new Set<string>(
      catalog
        ? catalog.sources.flatMap((s) =>
            s.tables
              .filter((t) => t.canQuery && Boolean(t.location))
              .map((t) => t.assetId),
          )
        : [],
    );

    const now = new Date();
    const productIds = new Set<string>();
    for (const port of ports) {
      productIds.add(port.dataProductId);
      let anyMissing = false;
      for (const ip of port.inputPorts) {
        if (!ip.sourceAssetId) continue;
        const hasAccess = queryable.has(ip.sourceAssetId);
        if (!hasAccess) anyMissing = true;
        if (hasAccess !== ip.owningGroupHasAccess) {
          await this.prisma.dataProductInputPort.update({
            where: { id: ip.id },
            data: { owningGroupHasAccess: hasAccess, lastCheckedAt: now },
          });
        }
      }
      if (anyMissing && !port.unavailableAt) {
        await this.prisma.dataProductOutputPort.update({
          where: { id: port.id },
          data: {
            unavailableAt: now,
            unavailableWhy:
              'The owning group no longer has read access to one or more Input Ports.',
          },
        });
      } else if (!anyMissing && port.unavailableAt) {
        await this.prisma.dataProductOutputPort.update({
          where: { id: port.id },
          data: {
            unavailableAt: null,
            unavailableWhy: null,
          },
        });
      }
    }

    for (const productId of productIds) {
      await this.recomputeHealth(productId);
    }
  }

  // ── Internal helpers ────────────────────────────────────────────────────

  private async activeBlocksForInputs(
    tx: Pick<Prisma.TransactionClient, 'dataProductBlock' | 'asset'>,
    productId: string,
    inputIds: readonly string[],
  ): Promise<
    Map<
      string,
      {
        scopeType: string;
        scopeId: string;
        blockedBy: string | null;
        blockedAt: Date;
        reason: string | null;
      }
    >
  > {
    const out = new Map<
      string,
      {
        scopeType: string;
        scopeId: string;
        blockedBy: string | null;
        blockedAt: Date;
        reason: string | null;
      }
    >();
    if (!inputIds.length) return out;
    const blocks = await tx.dataProductBlock.findMany({
      where: { dataProductId: productId, liftedAt: null },
      orderBy: { blockedAt: 'desc' },
    });
    if (!blocks.length) return out;
    const assetBlocks = new Map<string, (typeof blocks)[number]>();
    const sourceBlocks = new Map<string, (typeof blocks)[number]>();
    for (const b of blocks) {
      if (b.scopeType === 'asset' && !assetBlocks.has(b.scopeId)) {
        assetBlocks.set(b.scopeId, b);
      } else if (b.scopeType === 'source' && !sourceBlocks.has(b.scopeId)) {
        sourceBlocks.set(b.scopeId, b);
      }
    }
    const sourceOf = new Map<string, string>();
    if (sourceBlocks.size) {
      const assets = await tx.asset.findMany({
        where: { id: { in: [...inputIds] } },
        select: { id: true, sourceId: true },
      });
      for (const a of assets) sourceOf.set(a.id, a.sourceId);
    }
    for (const inputId of inputIds) {
      const match =
        assetBlocks.get(inputId) ??
        (sourceOf.has(inputId)
          ? sourceBlocks.get(sourceOf.get(inputId)!)
          : undefined);
      if (match) {
        out.set(inputId, {
          scopeType: match.scopeType,
          scopeId: match.scopeId,
          blockedBy: match.blockedBy,
          blockedAt: match.blockedAt,
          reason: match.reason,
        });
      }
    }
    return out;
  }

  private async findProductOrThrow(idOrSlug: string) {
    const row = await this.prisma.dataProduct.findFirst({
      where: isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
      include: { outputPorts: true },
    });
    if (!row) throw new NotFoundException('No Data Product has this id.');
    return row;
  }

  private async mayEditProduct(
    product: {
      ownerUserRef: string;
      stewardUserRefs: string[];
      owningGroupId: string;
    },
    person: ClsPerson,
  ): Promise<boolean> {
    if (await this.mayManageProduct(product, person)) return true;
    return (
      (await this.can('data_product.publish')) &&
      person.groupIds.includes(product.owningGroupId)
    );
  }

  private async mayManageProduct(
    product: { ownerUserRef: string; stewardUserRefs: string[] },
    person: ClsPerson,
  ): Promise<boolean> {
    if (await this.can('data_product.manage')) return true;
    return (
      product.ownerUserRef === person.actorRef ||
      product.stewardUserRefs.includes(person.actorRef)
    );
  }

  private async insertOutputPortTx(
    tx: Prisma.TransactionClient,
    params: {
      productId: string;
      slug: string;
      sourceId: string;
      portName: string;
      displayName: string;
      description: string;
      owningGroupId: string;
      isRequiredForHealth: boolean;
      sampleQueries?: { title: string; sql: string }[];
      prepared: PreparedPort;
      person: ClsPerson;
      actorRef: string;
    },
  ): Promise<{ portId: string; backingAssetId: string }> {
    const backingAssetId = randomUUID();
    const portId = randomUUID();
    const sqlName = `products.${params.slug}.${params.portName}`;
    const defaultSamples =
      params.sampleQueries && params.sampleQueries.length
        ? params.sampleQueries
        : [
            {
              title: 'Preview 25 rows',
              sql: `SELECT * FROM ${sqlName} LIMIT 25`,
            },
          ];

    await tx.asset.create({
      data: {
        id: backingAssetId,
        hash: backingAssetId,
        checksum: checksum(
          params.prepared.sqlDefinition ??
            `${params.prepared.sourceAssetId}:${params.prepared.selectedColumns.join(',')}`,
        ),
        name: params.portName,
        externalUrl: `classifyre://data-products/${params.productId}/ports/${portId}`,
        urn: `classifyre://products/${params.slug}/${params.portName}`,
        assetType: 'table',
        sourceType: AssetType.DATA_PRODUCT,
        sourceId: params.sourceId,
        status: 'NEW',
        metadata: this.outputPortAssetMetadata({
          productId: params.productId,
          slug: params.slug,
          portId,
          backingAssetId,
          portName: params.portName,
          portType: params.prepared.portType,
          columns: params.prepared.columns,
        }),
      },
    });

    await tx.dataProductOutputPort.create({
      data: {
        id: portId,
        dataProductId: params.productId,
        portName: params.portName,
        displayName: params.displayName,
        description: params.description,
        portType: params.prepared.portType,
        backingAssetId,
        owningGroupId: params.owningGroupId,
        sqlDefinition: params.prepared.sqlDefinition,
        sourceAssetId: params.prepared.sourceAssetId,
        selectedColumns: params.prepared.selectedColumns,
        inputs: params.prepared.inputIds,
        columns: params.prepared.columns as unknown as Prisma.InputJsonValue,
        lineage: params.prepared.lineage as unknown as Prisma.InputJsonValue,
        isRequiredForHealth: params.isRequiredForHealth,
        sampleQueries: defaultSamples,
        createdBy: params.actorRef,
        updatedBy: params.actorRef,
      },
    });

    const activeBlocks = await this.activeBlocksForInputs(
      tx,
      params.productId,
      params.prepared.inputIds,
    );
    for (const inputId of params.prepared.inputIds) {
      const meta = params.prepared.inputKinds.get(inputId);
      const block = activeBlocks.get(inputId);
      await tx.dataProductInputPort.create({
        data: {
          dataProductId: params.productId,
          outputPortId: portId,
          inputKind: meta?.kind ?? 'catalog_asset',
          sourceAssetId: inputId,
          upstreamOutputPortId: meta?.upstreamPortId ?? null,
          derivationMode: 'auto_derived',
          ...(block
            ? {
                isBlocked: true,
                blockedScopeType: block.scopeType,
                blockedScopeId: block.scopeId,
                blockedBy: block.blockedBy,
                blockedAt: block.blockedAt,
                blockedReason: block.reason,
              }
            : {}),
        },
      });
    }

    // Backing Asset is born governed by the Data Product owner
    await tx.governanceRole.create({
      data: {
        scopeType: 'ASSET',
        scopeId: backingAssetId,
        role: 'OWNER',
        principalRef: params.person.actorRef,
        assignedBy: params.actorRef,
      },
    });
    if (params.description) {
      await tx.assetGovernance.create({
        data: {
          assetId: backingAssetId,
          description: params.description,
          updatedBy: params.actorRef,
        },
      });
    }

    return { portId, backingAssetId };
  }

  private async preparePort(
    input: InitialOutputPortInputDto,
    owningGroupId: string,
    person: ClsPerson,
    existingPortId?: string,
  ): Promise<PreparedPort> {
    const portType = input.portType ?? 'live_sql';
    const tables = await this.catalog.tables();
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));

    let sqlDefinition: string | null = null;
    let sourceAssetId: string | null = null;
    let selectedColumns: string[] = [];
    let inputIds: string[] = [];
    let inputKinds = new Map<
      string,
      {
        kind: 'catalog_asset' | 'upstream_output_port';
        upstreamPortId?: string;
      }
    >();
    let columns: DatasetColumn[] = [];
    let lineage: DescribedLineage[] = [];
    const problems: string[] = [];

    if (portType === 'governed_table') {
      if (!input.sourceAssetId) {
        throw new BadRequestException(
          'Select a source table for a Governed Table Output Port.',
        );
      }
      const sourceTable = tables.tables.find(
        (t) => t.assetId === input.sourceAssetId,
      );
      if (!sourceTable) {
        throw new NotFoundException('No queryable table has this asset id.');
      }
      sourceAssetId = sourceTable.assetId;
      selectedColumns = input.selectedColumns ?? [];
      inputIds = [sourceTable.assetId];
      const upstreamPort = await this.prisma.dataProductOutputPort.findUnique({
        where: { backingAssetId: sourceTable.assetId },
        select: { id: true },
      });
      inputKinds.set(sourceTable.assetId, {
        kind: upstreamPort ? 'upstream_output_port' : 'catalog_asset',
        ...(upstreamPort ? { upstreamPortId: upstreamPort.id } : {}),
      });
      columns = governedTableColumns(
        sourceTable.assetId,
        sourceTable.columns ?? [],
        selectedColumns,
      );
      if (!columns.length) {
        problems.push(
          'The selected source table has no recorded columns (or none matched selectedColumns).',
        );
      }
      lineage = [
        {
          table: sourceTable.sqlName,
          fields: columns.map((c) => ({
            downstream: c.name,
            upstreams: [c.name],
            transform: 'IDENTITY',
            type: 'IDENTITY',
          })),
        },
      ];
      sqlDefinition = governedTableSql(
        sourceTable.sqlName,
        columns,
        selectedColumns,
      );
    } else {
      sqlDefinition = this.validateSql(input.sqlDefinition);
      const described = await this.runs.describe(sqlDefinition);
      if ('error' in described) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: described.error.code,
          message: described.error.message,
        });
      }
      const resolved = await this.resolveInputTables(
        described.description.tables,
        tables.tables,
        existingPortId,
      );
      inputIds = resolved.inputIds;
      inputKinds = resolved.inputKinds;
      problems.push(...resolved.problems);
      const bySql = new Map(tables.tables.map((t) => [t.sqlName, t.assetId]));
      columns = datasetColumns(
        described.description.columns,
        described.description.lineage,
        (name) => bySql.get(name),
      );
      lineage = described.description.lineage;
    }

    if (!inputIds.length) {
      problems.push('An Output Port must read at least one table.');
    }

    const groupCatalog = await this.resolver.catalogForGroup(owningGroupId);
    const inputDtos = await this.previewInputViews(inputIds, {
      tables: tables.tables,
      sources: tables.sources,
      groupCatalog: groupCatalog ?? emptyCatalog(),
      person,
    });
    problems.push(
      ...(await this.publishProblems(inputIds, inputDtos, owningGroupId)),
    );

    if (problems.length) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'CANNOT_PUBLISH_DATA_PRODUCT',
        message: problems.join(' '),
        problems,
      });
    }

    return {
      portType,
      sqlDefinition,
      sourceAssetId,
      selectedColumns,
      inputIds,
      inputKinds,
      inputNames: inputIds.map((id) => sqlOf.get(id) ?? id),
      columns,
      lineage,
      sqlOf,
    };
  }

  /**
   * Resolve SQL table names to asset IDs, detect chained upstream Data Product
   * Output Ports, and enforce DFS cycle detection (RFC-DP-001 §4.1).
   */
  private async resolveInputTables(
    sqlNames: string[],
    tables: Omit<CatalogTable, 'canQuery'>[],
    existingPortId?: string,
  ): Promise<{
    inputIds: string[];
    inputKinds: Map<
      string,
      {
        kind: 'catalog_asset' | 'upstream_output_port';
        upstreamPortId?: string;
      }
    >;
    problems: string[];
  }> {
    const problems: string[] = [];
    const inputIds: string[] = [];
    const inputKinds = new Map<
      string,
      {
        kind: 'catalog_asset' | 'upstream_output_port';
        upstreamPortId?: string;
      }
    >();

    const portAssetIds: string[] = [];
    for (const name of sqlNames) {
      const table = tables.find((t) => t.sqlName === name.toLowerCase());
      if (!table) continue;
      inputIds.push(table.assetId);
      if (table.location?.kind === 'dataset') {
        portAssetIds.push(table.assetId);
      } else {
        inputKinds.set(table.assetId, { kind: 'catalog_asset' });
      }
    }

    if (portAssetIds.length) {
      const upstreamPorts = await this.prisma.dataProductOutputPort.findMany({
        where: { backingAssetId: { in: portAssetIds } },
        select: { id: true, backingAssetId: true },
      });
      const byAsset = new Map(
        upstreamPorts.map((p) => [p.backingAssetId, p.id] as const),
      );
      for (const aid of portAssetIds) {
        const upId = byAsset.get(aid);
        inputKinds.set(aid, {
          kind: 'upstream_output_port',
          ...(upId ? { upstreamPortId: upId } : {}),
        });
      }
      if (existingPortId) {
        const hasCycle = await this.wouldCreateCycle(
          existingPortId,
          upstreamPorts.map((p) => p.id),
        );
        if (hasCycle) {
          throw new BadRequestException({
            statusCode: 400,
            error: 'Bad Request',
            code: 'CYCLIC_DATA_PRODUCT_DEPENDENCY',
            message:
              'Cyclic Data Product dependency detected: an Output Port cannot directly or indirectly depend on itself.',
          });
        }
      }
    }

    return {
      inputIds: [...new Set(inputIds)],
      inputKinds,
      problems,
    };
  }

  /** DFS cycle check over `data_product_input_ports` chaining edges. */
  private async wouldCreateCycle(
    targetPortId: string,
    upstreamPortIds: string[],
  ): Promise<boolean> {
    if (!upstreamPortIds.length) return false;
    const allEdges = await this.prisma.dataProductInputPort.findMany({
      where: {
        upstreamOutputPortId: { not: null },
        outputPortId: { not: null },
      },
      select: { outputPortId: true, upstreamOutputPortId: true },
    });
    const adj = new Map<string, string[]>();
    for (const e of allEdges) {
      if (!e.outputPortId || !e.upstreamOutputPortId) continue;
      const list = adj.get(e.outputPortId) ?? [];
      list.push(e.upstreamOutputPortId);
      adj.set(e.outputPortId, list);
    }
    const visited = new Set<string>();
    const stack = [...upstreamPortIds];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === targetPortId) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const next of adj.get(cur) ?? []) {
        stack.push(next);
      }
    }
    return false;
  }

  private async publishProblems(
    inputIds: string[],
    inputs: DataProductInputPortDto[],
    groupId: string | null,
  ): Promise<string[]> {
    const problems: string[] = [];
    if (
      !(await this.can('data_product.publish')) &&
      inputs.some((input) => !input.youGovern)
    ) {
      problems.push(
        'Publishing a Data Product needs the Data product publisher role, or owning or stewarding every Input Port table.',
      );
    }
    const mine = await this.catalog.catalog();
    const queryable = new Set(
      mine.sources.flatMap((s) =>
        s.tables.filter((t) => t.canQuery).map((t) => t.assetId),
      ),
    );
    const notMine = inputIds.filter((id) => !queryable.has(id));
    if (notMine.length) {
      problems.push(
        'You can only include Input Port tables you can query yourself.',
      );
    }
    if (groupId) {
      const missing = inputs.filter((input) => input.groupCanQuery === false);
      if (missing.length) {
        problems.push(
          `The owning group cannot query ${missing.map((m) => m.sqlName).join(', ')}: give it access first.`,
        );
      }
      problems.push(
        ...rowProblems(inputs.filter((input) => input.groupCanQuery)),
      );
    }
    return problems;
  }

  private async grantGroupInternal(
    principal: Principal,
    productId: string,
    input: CreateDataProductGrantDto,
  ): Promise<string> {
    const role = input.role ?? 'data-reader';
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const actorRef = this.actors.current().ref ?? null;

    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: { dataProductId: productId },
      select: { backingAssetId: true },
    });

    const compiledGrantIds: string[] = [];
    const wsId = ports.length ? this.workspaceId() : null;
    try {
      for (const port of ports) {
        const grantId = await this.compileGrantToPort(
          principal,
          { groupId: input.groupId, role, expiresAt },
          port.backingAssetId,
        );
        if (grantId) compiledGrantIds.push(grantId);
      }
    } catch (error) {
      // Best-effort rollback of any port IAM grants created before the failure
      // so the Data Product never ends up partially granted.
      if (wsId) {
        for (const id of compiledGrantIds) {
          await this.access.removeGrant(principal, id, wsId).catch(() => {});
        }
      }
      throw error;
    }

    const grant = await this.prisma.dataProductGrant.upsert({
      where: {
        dataProductId_groupId_role: {
          dataProductId: productId,
          groupId: input.groupId,
          role,
        },
      },
      create: {
        dataProductId: productId,
        groupId: input.groupId,
        role,
        expiresAt,
        grantedBy: actorRef,
      },
      update: {
        expiresAt,
        grantedBy: actorRef,
      },
    });

    return grant.id;
  }

  private async compileGrantToPort(
    principal: Principal,
    grant: { groupId: string; role: string; expiresAt: Date | null },
    backingAssetId: string,
  ): Promise<string | undefined> {
    try {
      const view = await this.access.addGrant(
        principal,
        {
          subjectType: 'group',
          subjectId: grant.groupId,
          roleKey: grant.role,
          scopeType: 'asset',
          scopeId: resourceScopeId(this.workspaceId(), backingAssetId),
          ...(grant.expiresAt
            ? { expiresAt: grant.expiresAt.toISOString() }
            : {}),
        },
        await this.ownerHoldings(),
      );
      return view?.id;
    } catch (error) {
      this.logger.warn(
        `Could not compile Data Product grant for group ${grant.groupId} on port asset ${backingAssetId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  private async ownerHoldings(): Promise<Set<Capability>> {
    const capabilities = new Set(
      await this.policy.capabilities(this.actors.current()),
    );
    capabilities.add('data.query');
    capabilities.add('data.connect');
    return capabilities;
  }

  private async syncSqlGatewayExposure(
    productId: string,
    open: boolean,
  ): Promise<void> {
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: { dataProductId: productId },
      select: {
        backingAssetId: true,
        sqlGatewayOverride: true,
        inputs: true,
      },
    });
    const actorRef = this.actors.current().ref ?? null;
    for (const port of ports) {
      const effectiveOpen =
        port.sqlGatewayOverride !== null ? port.sqlGatewayOverride : open;
      if (effectiveOpen) {
        await this.prisma.dataConnectionExposure.upsert({
          where: {
            scopeType_scopeId: {
              scopeType: 'ASSET',
              scopeId: port.backingAssetId,
            },
          },
          create: {
            scopeType: 'ASSET',
            scopeId: port.backingAssetId,
            open: true,
            openedBy: actorRef,
          },
          update: { open: true, openedBy: actorRef, openedAt: new Date() },
        });
      } else {
        await this.prisma.dataConnectionExposure.deleteMany({
          where: { scopeType: 'ASSET', scopeId: port.backingAssetId },
        });
      }
    }
  }

  private columnView(
    column: DatasetColumn,
    floor:
      | {
          floor: Classification | null;
          from: { assetId: string; column: string }[];
          traced: boolean;
        }
      | undefined,
    sqlOf: Map<string, string>,
  ): DataProductColumnDto {
    const named = (u: { assetId: string; column: string }) => ({
      assetId: u.assetId,
      table: sqlOf.get(u.assetId) ?? u.assetId,
      column: u.column,
    });
    return {
      name: column.name,
      type: column.type,
      floor: floor?.floor ?? null,
      from: (floor?.from ?? []).map(named),
      upstreams: column.upstreams.map(named),
      traced: floor ? floor.traced : column.traced,
      transform: column.transform ?? null,
    };
  }

  private async previewInputViews(
    inputIds: string[],
    context: {
      tables: Omit<CatalogTable, 'canQuery'>[];
      sources: { id: string; name: string }[];
      groupCatalog: QueryCatalog | null;
      person?: ClsPerson;
    },
  ): Promise<DataProductInputPortDto[]> {
    if (!inputIds.length) return [];
    const tables = inputIds
      .map((id) => context.tables.find((t) => t.assetId === id))
      .filter((t): t is Omit<CatalogTable, 'canQuery'> => Boolean(t));
    const sourceIds = [...new Set(tables.map((t) => t.sourceId))];
    const [own, bySource, governed] = await Promise.all([
      this.prisma.governanceRole.findMany({
        where: { scopeType: 'ASSET', scopeId: { in: inputIds }, dateOut: null },
      }),
      this.prisma.governanceRole.findMany({
        where: {
          scopeType: 'SOURCE',
          scopeId: { in: sourceIds },
          dateOut: null,
        },
      }),
      context.person
        ? governedDataScope(this.prisma, context.person)
        : Promise.resolve({
            assetIds: [] as string[],
            sourceIds: [] as string[],
          }),
    ]);
    const answered = new Map<string, string[]>();
    for (const table of tables) {
      const roles = effectiveRoles(
        own.filter((r) => r.scopeId === table.assetId),
        bySource.filter((r) => r.scopeId === table.sourceId),
      );
      const owners = roles.filter((r) => r.role === 'OWNER');
      const pick = owners.length
        ? owners
        : roles.filter((r) => r.role === 'STEWARD');
      answered.set(
        table.assetId,
        pick.map((r) => r.principalRef),
      );
    }
    const names = await this.names([...answered.values()].flat());
    const groupTables = context.groupCatalog
      ? new Map(
          context.groupCatalog.sources
            .flatMap((s) => s.tables)
            .map((t) => [t.assetId, t]),
        )
      : null;
    const sourceName = new Map(context.sources.map((s) => [s.id, s.name]));
    return tables.map((table) => ({
      inputKind:
        table.location?.kind === 'dataset'
          ? 'upstream_output_port'
          : 'catalog_asset',
      assetId: table.assetId,
      sqlName: table.sqlName,
      name: table.name,
      sourceId: table.sourceId,
      sourceName: sourceName.get(table.sourceId) ?? table.sourceId,
      answeredBy: (answered.get(table.assetId) ?? []).map((ref) => ({
        ref,
        name: names.get(ref) ?? ref,
      })),
      groupCanQuery: groupTables
        ? Boolean(groupTables.get(table.assetId)?.canQuery)
        : null,
      groupRows: groupTables
        ? groupRowsOf(groupTables.get(table.assetId))
        : null,
      youGovern:
        governed.assetIds.includes(table.assetId) ||
        governed.sourceIds.includes(table.sourceId),
      blocked: false,
    }));
  }

  private async inputViewsForPort(
    inputPorts: {
      id: string;
      outputPortId: string | null;
      inputKind: string;
      sourceAssetId: string | null;
      isBlocked: boolean;
      blockedReason: string | null;
      blockedBy: string | null;
      blockedAt: Date | null;
      owningGroupHasAccess: boolean;
    }[],
    context: {
      tables: Omit<CatalogTable, 'canQuery'>[];
      sources: { id: string; name: string }[];
      groupCatalog: QueryCatalog | null;
      person?: ClsPerson;
      names: Map<string, string>;
      outputPortName: string;
    },
  ): Promise<DataProductInputPortDto[]> {
    const assetIds = inputPorts
      .map((ip) => ip.sourceAssetId)
      .filter((id): id is string => Boolean(id));
    const base = await this.previewInputViews(assetIds, context);
    const byAsset = new Map(base.map((b) => [b.assetId, b] as const));

    return inputPorts
      .filter((ip) => ip.sourceAssetId && byAsset.has(ip.sourceAssetId))
      .map((ip) => {
        const b = byAsset.get(ip.sourceAssetId!)!;
        return {
          ...b,
          id: ip.id,
          outputPortId: ip.outputPortId,
          outputPortName: context.outputPortName,
          inputKind: ip.inputKind,
          groupCanQuery: ip.owningGroupHasAccess,
          blocked: ip.isBlocked,
          blockedReason: ip.blockedReason,
          blockedBy: ip.blockedBy
            ? {
                ref: ip.blockedBy,
                name: context.names.get(ip.blockedBy) ?? ip.blockedBy,
              }
            : null,
          blockedAt: ip.blockedAt,
        };
      });
  }

  private async inputTarget(
    scopeType: unknown,
    scopeId: unknown,
  ): Promise<{
    scopeType: 'asset' | 'source';
    id: string;
    sourceId: string;
    name: string;
  }> {
    if (scopeType !== 'asset' && scopeType !== 'source') {
      throw new BadRequestException('Name a table (asset) or a source.');
    }
    if (typeof scopeId !== 'string' || !scopeId) {
      throw new BadRequestException('Name the table or source.');
    }
    if (scopeType === 'asset') {
      const asset = await this.prisma.asset.findUnique({
        where: { id: scopeId },
        select: { id: true, name: true, sourceId: true },
      });
      if (!asset) throw new NotFoundException('No table has this id.');
      return {
        scopeType,
        id: asset.id,
        sourceId: asset.sourceId,
        name: asset.name,
      };
    }
    const source = await this.prisma.source.findUnique({
      where: { id: scopeId },
      select: { id: true, name: true },
    });
    if (!source) throw new NotFoundException('No source has this id.');
    return { scopeType, id: source.id, sourceId: source.id, name: source.name };
  }

  private async mayBlock(target: {
    scopeType: 'asset' | 'source';
    id: string;
    sourceId: string;
  }): Promise<boolean> {
    if (await this.can('asset.govern')) return true;
    const person = this.optionalPerson();
    if (!person) return false;
    const rows = await this.prisma.governanceRole.findMany({
      where: {
        OR: [
          ...(target.scopeType === 'asset'
            ? [{ scopeType: 'ASSET' as const, scopeId: target.id }]
            : []),
          { scopeType: 'SOURCE' as const, scopeId: target.sourceId },
        ],
      },
    });
    return holdsRole(rows, person, ['OWNER', 'STEWARD']);
  }

  private async tellInputOwners(
    inputIds: string[],
    dataProductId: string,
    dataProductName: string,
    outputPortSqlName: string,
    audienceNames: Map<string, string>,
  ): Promise<void> {
    const actor = this.actors.current();
    const actorName =
      actor.displayName ??
      (await this.names([actor.id ?? ''])).get(actor.id ?? '') ??
      'Someone';
    const audience = audienceNames.size
      ? [...audienceNames.values()].join(', ')
      : 'granted Data Product consumers';
    const tables = await this.catalog.tables();
    for (const inputId of inputIds) {
      const table = tables.tables.find((t) => t.assetId === inputId);
      await this.notifier.dataProductInputLinked({
        inputAssetId: inputId,
        inputName: table?.sqlName ?? inputId,
        dataProductId,
        dataProductName,
        outputPortSqlName,
        audience,
        actorRef: actor.id ?? null,
        actorName,
      });
      void this.events?.record({
        type: 'data_product.input_linked',
        actor,
        channel: 'rest',
        subject: { id: dataProductId, name: dataProductName },
        data: {
          dataProductId,
          outputPortSqlName,
          inputAssetId: inputId,
          inputName: table?.sqlName ?? inputId,
        },
      });
    }
  }

  private async writeLineage(
    backingAssetId: string,
    sourceId: string,
    prepared: PreparedPort,
  ): Promise<void> {
    const assetOf = new Map(
      [...prepared.sqlOf].map(([id, name]) => [name, id]),
    );
    const fieldsOf = new Map<string, DescribedLineage['fields']>();
    for (const entry of prepared.lineage) {
      const id = assetOf.get(entry.table.toLowerCase());
      if (id) fieldsOf.set(id, entry.fields);
    }
    await this.prisma.$transaction([
      this.prisma.edge.deleteMany({
        where: {
          toType: 'asset',
          toId: backingAssetId,
          assertedBySourceId: sourceId,
        },
      }),
      this.prisma.edge.createMany({
        data: prepared.inputIds.map((inputId) => {
          const fields = fieldsOf.get(inputId) ?? [];
          return {
            fromType: 'asset',
            fromId: inputId,
            toType: 'asset',
            toId: backingAssetId,
            relationType: 'VIEW',
            relationClass: 'FLOW' as const,
            granularity: fields.length
              ? ('FIELD' as const)
              : ('DATASET' as const),
            method: 'SQL_PARSED' as const,
            origin: 'SOURCE_DERIVED' as const,
            confidence: 0.9,
            ...(fields.length ? { fieldMappings: fields } : {}),
            evidence: { sql: prepared.sqlDefinition ?? '' },
            viaType: 'data_product_output',
            viaId: backingAssetId,
            assertedBySourceId: sourceId,
          };
        }),
        skipDuplicates: true,
      }),
    ]);
  }

  private outputPortAssetMetadata(input: {
    productId: string;
    slug: string;
    portId: string;
    backingAssetId: string;
    portName: string;
    portType: string;
    columns: DatasetColumn[];
  }): Prisma.InputJsonValue {
    return {
      data_product_id: input.productId,
      product_slug: input.slug,
      output_port_id: input.portId,
      backing_asset_id: input.backingAssetId,
      port_name: input.portName,
      port_type: input.portType,
      table_name: input.portName,
      table_type: 'DATA_PRODUCT_OUTPUT',
      columns: input.columns.map((c) => ({ name: c.name, type: c.type })),
    };
  }

  private recordAudit(
    operation: string,
    productId: string,
    entityName: string,
    changes: AuditChange[],
    inputIds: string[],
    portAssetIds: string[] = [],
    extraSourceId?: string,
  ): void {
    void this.audit.record({
      actor: this.actors.current(),
      channel: 'rest',
      capability: 'data_product.publish',
      operation,
      entityType: 'data-product',
      entityId: productId,
      entityName,
      resources: [
        DATA_RESOURCE,
        dataProductResource(productId),
        ...portAssetIds.flatMap((aid) => [
          outputPortResource(aid),
          ...governanceResources({ assetId: aid, sourceId: extraSourceId }),
        ]),
        ...inputIds.map((id) => assetResource(id)),
        ...(extraSourceId ? [sourceResource(extraSourceId)] : []),
      ],
      fields: changes.map((c) => c.field),
      changes,
    });
  }

  // ── Input validation ────────────────────────────────────────────────────

  private validateDisplayName(value: unknown, label: string): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`Provide a ${label}.`);
    }
    const text = value.trim();
    if (text.length > NAME_MAX) {
      throw new BadRequestException(
        `${label} must be at most ${NAME_MAX} characters.`,
      );
    }
    return text;
  }

  private validateSlug(value: unknown, what: string): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`Provide a ${what}.`);
    }
    const id = sqlIdentifier(value.trim(), what === 'domain' ? 'data' : 'dp');
    if (id.length > SLUG_MAX) {
      throw new BadRequestException(
        `${what} must be at most ${SLUG_MAX} characters.`,
      );
    }
    return id;
  }

  private validateDescription(value: unknown): string {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') {
      throw new BadRequestException('Description must be text.');
    }
    const text = value.trim();
    if (text.length > DESCRIPTION_MAX) {
      throw new BadRequestException(
        `Description must be at most ${DESCRIPTION_MAX} characters.`,
      );
    }
    return text;
  }

  private validateSql(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(
        'Write the SELECT query for this Output Port.',
      );
    }
    const text = value.trim().replace(/;\s*$/, '');
    if (text.length > SQL_MAX) {
      throw new BadRequestException(
        'SQL definition must be at most 100,000 characters.',
      );
    }
    return text;
  }

  private validateGroupId(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException('Select an owning group.');
    }
    return value.trim();
  }
}

function checksum(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function normalizeTags(tags?: string[]): string[] {
  if (!Array.isArray(tags)) return [];
  return [
    ...new Set(
      tags
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 48),
    ),
  ].slice(0, 20);
}

function parseHealthSummary(
  raw: unknown,
  fallbackPorts: number,
): ProductHealthSummary {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    totalPorts:
      typeof obj.totalPorts === 'number' ? obj.totalPorts : fallbackPorts,
    healthyPorts:
      typeof obj.healthyPorts === 'number' ? obj.healthyPorts : fallbackPorts,
    failingQualityPorts:
      typeof obj.failingQualityPorts === 'number' ? obj.failingQualityPorts : 0,
    blockedPorts: typeof obj.blockedPorts === 'number' ? obj.blockedPorts : 0,
    unavailablePorts:
      typeof obj.unavailablePorts === 'number' ? obj.unavailablePorts : 0,
    updatedAt:
      typeof obj.updatedAt === 'string'
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

function parseSampleQueries(raw: unknown): { title: string; sql: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const obj = entry as Record<string, unknown> | null;
    if (obj && typeof obj.title === 'string' && typeof obj.sql === 'string') {
      return [{ title: obj.title, sql: obj.sql }];
    }
    return [];
  });
}

function emptyCatalog(): QueryCatalog {
  return {
    canQueryAll: false,
    limits: { maxRows: 0, timeoutSeconds: 0, exportMaxRows: 0 },
    sources: [],
  };
}
