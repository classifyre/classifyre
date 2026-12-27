import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AssetType, DetectorType, FindingStatus, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import {
  EMPTY_VISUAL_QUERY_SPEC,
  VisualQuerySpecSchema,
  type VisualQuerySpec,
} from '@workspace/schemas/visual-query';
import { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID, CLS_SLUG } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { ActorContextService } from '../identity/actor-context.service';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { subOf } from '../identity/actor-ref';
import {
  AuditTrailService,
  type AuditChange,
} from '../identity/audit-trail.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { AccessManagementService } from '../identity/access-management.service';
import type { IdentityService, Principal } from '../identity/identity.service';
import { IDENTITY } from '../identity/identity.tokens';
import { runAsPrincipal } from '../identity/principal-context';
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
import { GovernanceInsightsService } from '../governance/governance-insights.service';
import { GovernanceService } from '../governance/governance.service';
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
  consentForOtherTeam,
  consentRefused,
} from '../data-query/data-product-resolver';
import { withConsentedAssets } from '../data-query/data-principal';
import {
  extractThreePartNames,
  stripLiteralsAndComments,
} from '../data-query/sql-precheck';
import { madeFrom } from '../data-query/workflow-results';
import { DATA_PRODUCT_SQL_NAME, sqlIdentifier } from '../data-query/sql-names';
import {
  datasetColumns,
  detectBreakingSchemaChanges,
  parseDatasetColumns,
  type DatasetColumn,
  type DescribedLineage,
  type SchemaBreakingChangeSummary,
} from '../data-query/dataset-floor';
import {
  sameLink,
  workflowFields,
  WorkflowPortsService,
  type PortWorkflow,
} from './workflow-ports.service';
import { zipFiles } from '../standards/zip';
import { publicAppUrl } from '../public-url';
import { DomainEventsService } from '../events/domain-events.service';
import { groupRowsOf, rowProblems } from './data-product-input-rows';
import { restrictedProblems } from './data-product-restricted';
import {
  grownLineage,
  contractDrift,
  externalPortSql,
  parseExternalPortSql,
  traceLineage,
  type LineageCoverage,
  type LineageEdgeRow,
} from './external-lineage';
import {
  endsSoon,
  REMIND_DAYS,
  sunsetDue,
  sunsetProblem,
} from './data-product-sunset';
import {
  chainDepth,
  chainProblem,
  chainWarning,
  productsBelow,
} from './data-product-chain';
import {
  causeDetail,
  computeProductHealth,
  DATA_PRODUCT_HEALTH_STATUSES,
  evaluateCertificationGate,
  HEALTH_CAUSE_KINDS,
  nextCertification,
  type CertificationState,
  type HealthCause,
  type DataProductBadge,
  type DataProductLifecycleStatus,
  type ProductHealthSummary,
} from './data-product-health';
import {
  DataProductConsentsService,
  parseApprovedColumns,
  type ConsentProduct,
  type ConsentState,
} from './data-product-consents.service';
import { productUsage } from './product-usage';
import {
  compareVersions,
  nextVersion,
  parseVersionPorts,
  sameSql,
  versionPortName,
  versionState,
  type VersionBump,
  type VersionPort,
} from './product-versions';
import {
  brokenBy,
  compareSemantics,
  parseSemantics,
  withoutBroken,
  type ProductSemantics,
  type SemanticPort,
  unpublishedSemantics,
} from './product-semantics';
import {
  DataProductDomainsService,
  TERM_LINKS,
  TERM_ROLE,
  splitTerms,
} from './data-product-domains.service';
import { termsOfAssets, type TermRef } from '../glossary/asset-terms';
import {
  CONSENT_GIVEN,
  agentApprovalProblem,
  columnsUsed,
  deciders,
} from './data-product-consent-rules';
import {
  declaredColumnsOf,
  resultNotes,
  resultProblems,
  type ResultContractColumn,
} from './result-contract';
import {
  buildOdpsManifest,
  parseGuidance,
  parseOdpsYaml,
  serializeOdpsYaml,
} from './data-products-odps';
import { portableYaml } from '../standards/bitol';
import type {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ClaimDataProductDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductColumnDto,
  DataProductConsentRequestDto,
  DataProductConsentUsageDto,
  DataProductSunsetDto,
  DataProductCertificationDto,
  DataProductConsumersDto,
  DataProductDto,
  DataProductGlossaryTermDto,
  DataProductGrantDto,
  DataProductInputConsentDto,
  DataProductInputOptionDto,
  DataProductInputPortDto,
  DataProductOptionsDto,
  DataProductOutputPortDto,
  ExternalPortViewDto,
  ExternalTargetDto,
  DataProductPendingDecisionsDto,
  DataProductSlaMetadataDto,
  DataProductSummaryDto,
  DataProductVersionDto,
  DecideDataProductAccessRequestDto,
  DecideInputConsentDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  MakeMainVersionDto,
  NextVersionDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  PublishOutputPortResultDto,
  RequestInputConsentDto,
  SaveOutputPortDraftDto,
  SavedOutputPortDraftDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
  ExternalPortSpecDto,
  WorkflowPortSpecDto,
} from './data-products.dto';

/** The period a product's usage is told for. */
const USAGE_DAYS = 30;
/** How far back the last read of a version is looked for. */
const LAST_READ_DAYS = 365;
const NAME_MAX = 120;
const SLUG_MAX = 63;
const DESCRIPTION_MAX = 4000;
const SQL_MAX = 100_000;

/** The version of a Data Product nothing was published from yet. */
const UNRELEASED = '0.0.0';

type PortInputKind = 'catalog_asset' | 'upstream_output_port';

interface PreparedPort {
  sqlDefinition: string;
  inputIds: string[];
  inputKinds: Map<string, { kind: PortInputKind; upstreamPortId?: string }>;
  inputNames: string[];
  columns: DatasetColumn[];
  lineage: DescribedLineage[];
  sqlOf: Map<string, string>;
  /** Inputs whose owner has to agree first: not ready to go live. */
  waitingFor: string[];
  /** The columns of each input the port returns (`columnsUsed`). */
  usage: Map<string, string[] | null>;
  /** Set for a port of an external Data Product. */
  external?: PreparedExternal;
  /** Descriptions and terms from the result table, for the column notes. */
  notes?: { columnName: string; description?: string; termId?: string }[];
}

/** An external port: one scanned table, and what the lineage graph knows. */
interface PreparedExternal {
  targetAssetId: string;
  columns: string[];
  transformationUrl: string | null;
  linkedAssetId: string | null;
  lineageInputs: string[];
  lineageCoverage: LineageCoverage;
  /** The contracted columns as the catalog typed them when published. */
  targetColumns: { name: string; type: string | null }[];
}

/** What an external port is asked to share (`ExternalPortSpecDto`). */
interface ExternalSpec {
  targetAssetId: string;
  columns: string[];
  transformationUrl: string | null;
  linkedAssetId: string | null;
}

/** An Output Port as a release puts it in front of readers. */
interface PortRelease {
  /** The port as it is; null for one that is added with its SQL. */
  port: PortRow | null;
  portName: string;
  displayName: string;
  description: string;
  owningGroupId: string;
  isRequiredForHealth: boolean;
  sampleQueries: { title: string; sql: string }[];
  /** Guidance to start with; a port that exists keeps what it has. */
  context?: unknown;
  prepared: PreparedPort;
  /** What its canvas opens with afterwards; left alone when not given. */
  draft?: PortDraft;
}

interface ReleaseInput {
  changes: PortRelease[];
  /** A live port that goes away with this version. */
  removed?: PortRow & { backingAssetId: string };
  /** Bring this version back instead of making a new one. */
  restore?: VersionRow;
  bump?: VersionBump;
  changeSummary?: string;
  previous?: 'retire' | 'keep';
  makeMain?: boolean;
  /** Checked metrics: they are what changes, the ports stay. */
  semantics?: ProductSemantics;
  /** What to do with metrics over a column or port that goes away. */
  metrics?: 'drop_broken';
}

/** A table readers got, and what it reads. */
interface ReleasedTable {
  backingAssetId: string;
  prepared: PreparedPort;
  isNew: boolean;
}

/** What is being worked on for a port, next to what readers get. */
interface PortDraft {
  spec: VisualQuerySpec;
  sql: string;
  sqlEdited: boolean;
  /** Asset ids of the tables it would read. */
  inputs: string[];
  /** An external port: the table and columns the SQL was written from. */
  external?: ExternalSpec;
}

/**
 * Governed Data Products (RFC-DP-001): multi-port consumption packages
 * exposing 1..N live query Output Ports under `products.<slug>.<port_name>` with
 * auto-derived Input Ports, owner consent, strict-floor mask inheritance,
 * unified product grants, certification gate, health rollup, upstream owner
 * Block controls, and Bitol ODPS ↔ ODCS interoperability.
 *
 * A port has a live part readers query (backing asset, SQL) and a draft part
 * (canvas, SQL). Saving a draft never touches what readers get; publishing
 * does, once the owner of every governed input agreed.
 */
/** The rows that link a product to its domains and to what it is about. */
function termLinks(
  dataProductId: string,
  domainIds: readonly string[],
  termIds: readonly string[],
): Prisma.DataProductGlossaryTermCreateManyInput[] {
  const domains = [...new Set(domainIds)];
  // A term is linked once; being a domain says more.
  const terms = [...new Set(termIds)].filter((id) => !domains.includes(id));
  return [
    ...domains.map((glossaryTermId, position) => ({
      dataProductId,
      glossaryTermId,
      role: TERM_ROLE.domain,
      position,
    })),
    ...terms.map((glossaryTermId, position) => ({
      dataProductId,
      glossaryTermId,
      role: TERM_ROLE.term,
      position,
    })),
  ];
}

const domainNames = (domains: readonly DataProductGlossaryTermDto[]) =>
  domains.map((d) => d.term).join(', ');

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
    private readonly consents: DataProductConsentsService,
    private readonly governance: GovernanceService,
    private readonly domains: DataProductDomainsService,
    private readonly workflowPorts: WorkflowPortsService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    @Optional() private readonly events?: DomainEventsService,
    @Optional() private readonly quality?: QualityService,
    @Optional() private readonly insights?: GovernanceInsightsService,
    @Optional()
    @Inject(IDENTITY)
    private readonly identity?: IdentityService,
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
              },
            },
          },
        });
        if (!port) return;
        await this.recomputeHealth(dataProductId, { teamTold: true });
        await this.notifier.dataProductUnavailable({
          dataProductId,
          dataProductName: port.dataProduct.name,
          outputPortSqlName: `products.${port.dataProduct.slug}.${port.portName}`,
          reason,
        });
      },
    );

    this.quality?.onEvaluationFinished(async (assetIds) => {
      await this.recomputeHealthForBackingAssets(assetIds);
    });

    // A scan may drop or retype a column an external port shares, or bring
    // lineage that shows where its columns come from.
    this.quality?.onScanFinished(async () => {
      if (
        await this.prisma.dataProductOutputPort.count({
          where: { portType: 'external_table', backingAssetId: { not: null } },
        })
      ) {
        await this.refreshExternalPorts();
      }
    });

    // A column restricted (or no longer) on a table an external port shares,
    // or on one it is built from: the port pauses (or serves again) before
    // the steward's change returns, not at the next scan.
    this.governance.onColumnAccessChanged(async (assetId) => {
      if (
        await this.prisma.dataProductOutputPort.count({
          where: {
            portType: 'external_table',
            backingAssetId: { not: null },
            OR: [
              { targetAssetId: assetId },
              { lineageInputs: { has: assetId } },
            ],
          },
        })
      ) {
        await this.reconcilePorts({ portType: 'external_table' });
      }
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

  person(): ClsPerson {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
    if (!person) {
      throw new ForbiddenException('Sign in to manage Data Products.');
    }
    return person;
  }

  /** Someone who has not signed in, reading a public workspace. */
  private isVisitor(): boolean {
    return (
      this.cls.isActive() &&
      this.cls.get<Principal | undefined>(CLS_PRINCIPAL)?.visitor === true
    );
  }

  optionalPerson(): ClsPerson | undefined {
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

  async names(refs: string[]): Promise<Map<string, string>> {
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
        canPropose: false,
        viaRole: false,
        groups: [],
        // Glossary terms, which visitors read: the list filters by them.
        domains: await this.domains.list(),
        canCreateDomain: false,
        editableProducts: [],
      };
    }
    const viaRole = await this.can('data_product.publish');
    const governed = viaRole
      ? null
      : await governedDataScope(this.prisma, person);
    const canManageAll = await this.can('data_product.manage');
    const [names, domains, products, canCreateDomain] = await Promise.all([
      this.names(person.groupIds.map((id) => `group:${id}`)),
      this.domains.list(),
      this.prisma.dataProduct.findMany({
        where: { lifecycleStatus: { not: 'retired' } },
        select: {
          id: true,
          slug: true,
          name: true,
          glossaryTerms: TERM_LINKS,
          owningGroupId: true,
          buildKind: true,
          ownerUserRef: true,
          stewardUserRefs: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.mayCreateDomain(),
    ]);

    const editableProducts = products
      .filter(
        (p) =>
          canManageAll ||
          p.ownerUserRef === person.actorRef ||
          p.stewardUserRefs.includes(person.actorRef) ||
          (viaRole &&
            p.owningGroupId !== null &&
            person.groupIds.includes(p.owningGroupId)),
      )
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        domains: splitTerms(p.glossaryTerms).domains,
        owningGroupId: p.owningGroupId,
        buildKind: buildKindOf(p.buildKind),
      }));

    return {
      canPublish:
        viaRole ||
        Boolean(governed?.assetIds.length || governed?.sourceIds.length),
      canPropose: await this.can('data_product.view'),
      viaRole,
      groups: person.groupIds
        .map((id) => ({ id, name: names.get(`group:${id}`) ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      domains,
      canCreateDomain,
      editableProducts,
    };
  }

  private async mayCreateDomain(): Promise<boolean> {
    return (
      (await this.can('data_product.publish')) ||
      (await this.can('glossary.edit'))
    );
  }

  /** A domain started from a Data Product: it is a glossary term from then on. */
  async createDomain(name: string): Promise<DataProductGlossaryTermDto> {
    const person = this.person();
    if (!(await this.mayCreateDomain())) {
      throw new ForbiddenException(
        'Starting a domain requires the Data product publisher role or the right to edit the glossary.',
      );
    }
    return this.domains.ensure(name, {
      actor: this.actors.current().ref ?? person.actorRef,
      approved: await this.can('glossary.approve'),
    });
  }

  /** Domains by name, for callers that have no ids: missing ones are started. */
  async domainIdsFor(names: readonly string[]): Promise<string[]> {
    const ids: string[] = [];
    for (const name of names) {
      const known = await this.domains.find(name);
      ids.push((known ?? (await this.createDomain(name))).id);
    }
    return ids;
  }

  /** Glossary terms by name or key; a term there is not is refused by name. */
  termIdsFor(names: readonly string[]): Promise<string[]> {
    return this.domains.termIds(names);
  }

  /** The storefront. Retired products are left out unless asked for. */
  async list(filters?: {
    /** Id or key of a domain, or several separated by commas. */
    domain?: string;
    badge?: string;
    health?: string;
    lifecycle?: string;
    glossaryTermId?: string;
    q?: string;
    /** Only the person's own: owner, steward, or member of the owning group. */
    mine?: boolean;
  }): Promise<DataProductSummaryDto[]> {
    const where: Prisma.DataProductWhereInput = {};
    const and: Prisma.DataProductWhereInput[] = [];
    if (filters?.mine) {
      const person = this.optionalPerson();
      if (!person) return [];
      and.push({
        OR: [
          { ownerUserRef: person.actorRef },
          { stewardUserRefs: { has: person.actorRef } },
          ...(person.groupIds.length
            ? [{ owningGroupId: { in: person.groupIds } }]
            : []),
        ],
      });
    }
    const domains = (filters?.domain ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
    const inDomains: Prisma.DataProductWhereInput | null = domains.length
      ? {
          glossaryTerms: {
            some: {
              role: TERM_ROLE.domain,
              glossaryTerm: {
                OR: [{ id: { in: domains } }, { key: { in: domains } }],
              },
            },
          },
        }
      : null;
    if (inDomains) and.push(inDomains);
    if (and.length) where.AND = and;
    if (filters?.badge?.trim()) where.badge = filters.badge.trim();
    const health = (filters?.health ?? '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    if (health.length) where.healthStatus = { in: health };
    if (filters?.lifecycle?.trim()) {
      where.lifecycleStatus = filters.lifecycle.trim();
    } else if (health.length) {
      // Nobody reads a draft yet: it has no health to speak of.
      where.lifecycleStatus = {
        notIn: [
          'proposed',
          'draft',
          ...(health.includes('retired') ? [] : ['retired']),
        ],
      };
    } else {
      where.lifecycleStatus = { not: 'retired' };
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
        {
          glossaryTerms: {
            some: {
              glossaryTerm: { term: { contains: q, mode: 'insensitive' } },
            },
          },
        },
        { description: { contains: q, mode: 'insensitive' } },
        { tags: { has: q.toLowerCase() } },
        { id: { in: await this.withMetricNamed(q) } },
      ];
    }

    const [rows, catalog] = await Promise.all([
      this.prisma.dataProduct.findMany({
        where,
        include: {
          outputPorts: {
            select: {
              id: true,
              backingAssetId: true,
              runtimeStatus: true,
              draft: true,
              versionId: true,
            },
          },
          inputPorts: {
            where: { derivationMode: 'auto_derived' },
            select: { sourceAssetId: true },
          },
          glossaryTerms: TERM_LINKS,
        },
        orderBy: [{ badge: 'desc' }, { updatedAt: 'desc' }],
      }),
      this.catalog.catalog(),
    ]);

    if (filters?.mine) {
      // Their own first: what they own, then steward, then what one of their
      // groups (or a group above them) runs. A broad group can run many.
      const ref = this.optionalPerson()?.actorRef;
      const rank = (row: (typeof rows)[number]) =>
        row.ownerUserRef === ref
          ? 0
          : ref && row.stewardUserRefs.includes(ref)
            ? 1
            : 2;
      rows.sort((a, b) => rank(a) - rank(b));
    }
    const queryableAssets = new Set(
      catalog.sources.flatMap((s) =>
        s.tables.filter((t) => t.canQuery).map((t) => t.assetId),
      ),
    );
    const portAssets = (row: (typeof rows)[number]) =>
      row.outputPorts.flatMap((op) => op.backingAssetId ?? []);
    const [names, reads, replacements] = await Promise.all([
      this.names([
        ...rows.map((r) => r.ownerUserRef),
        ...rows.map((r) => (r.owningGroupId ? `group:${r.owningGroupId}` : '')),
      ]),
      this.insights?.readsOf(rows.flatMap(portAssets), USAGE_DAYS * 2) ?? [],
      this.replacementsOf(rows),
    ]);
    const now = new Date();

    return rows.map((row) => {
      const ports = row.outputPorts.filter(isPort);
      return {
        usage: productUsage(portAssets(row), reads, USAGE_DAYS, now),
        createdAt: row.createdAt,
        id: row.id,
        slug: row.slug,
        name: row.name,
        ...splitTerms(row.glossaryTerms),
        description: row.description,
        owner: {
          ref: row.ownerUserRef,
          name: names.get(row.ownerUserRef) ?? row.ownerUserRef,
        },
        owningGroup: groupOf(row.owningGroupId, names),
        buildKind: buildKindOf(row.buildKind),
        lifecycleStatus: row.lifecycleStatus,
        badge: row.badge,
        currentVersion: row.currentVersion,
        healthStatus: row.healthStatus,
        healthSummary: parseHealthSummary(
          row.healthSummary,
          ports.length,
          row.healthStatus,
        ),
        sqlGatewayOpen: row.sqlGatewayOpen,
        tags: row.tags,
        outputPortCount: ports.length,
        inputPortCount: countInputs(
          row.inputPorts.map((ip) => ip.sourceAssetId),
          ports,
        ),
        canQuery: ports.some(
          (op) =>
            op.backingAssetId !== null &&
            queryableAssets.has(op.backingAssetId),
        ),
        sunset: sunsetView(row, replacements),
        certification: certificationView(row),
        updatedAt: row.updatedAt,
      };
    });
  }

  /** The port is null for the table of a version whose port is gone. */
  async getByOutputPortAssetId(backingAssetId: string): Promise<{
    product: DataProductDto;
    port: DataProductOutputPortDto | null;
  }> {
    const portRow = await this.prisma.dataProductOutputPort.findUnique({
      where: { backingAssetId },
      select: { dataProductId: true },
    });
    if (!portRow) {
      throw new NotFoundException(
        'No Data Product Output Port has this asset id.',
      );
    }
    const product = await this.get(portRow.dataProductId);
    const ofVersion = product.versions
      .flatMap((version) => version.ports)
      .find((port) => port.assetId === backingAssetId);
    const port = product.outputPorts.find(
      (p) => p.backingAssetId === backingAssetId || p.id === ofVersion?.id,
    );
    return { product, port: port ?? null };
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
        glossaryTerms: TERM_LINKS,
      },
    });
    if (!row) throw new NotFoundException('No Data Product has this id.');
    // Who has access, who asked for it and why is not the public's to read.
    if (this.isVisitor()) {
      row.grants = [];
      row.accessRequests = [];
    }
    /** The ports themselves, without the copies that serve a version. */
    const ports = row.outputPorts.filter(isPort);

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
      ports.map(async (op) => {
        if (!op.backingAssetId) return;
        floorMaps.set(
          op.backingAssetId,
          await this.catalog.datasetFloors(op.backingAssetId),
        );
      }),
    );

    const allRefs: string[] = [
      row.ownerUserRef,
      ...row.stewardUserRefs,
      row.owningGroupId ? `group:${row.owningGroupId}` : '',
      row.createdBy ?? '',
      ...row.outputPorts.map((op) =>
        op.owningGroupId ? `group:${op.owningGroupId}` : '',
      ),
      ...row.grants.map((g) => `group:${g.groupId}`),
      ...row.grants.map((g) => g.grantedBy ?? ''),
      ...row.accessRequests.map((r) => r.requesterRef),
      ...row.accessRequests.map((r) => `group:${r.groupId}`),
      ...row.accessRequests.map((r) => r.decidedBy ?? ''),
      ...row.versions.map((v) => v.publishedBy ?? ''),
      ...row.inputPorts.map((ip) => ip.blockedBy ?? ''),
    ];
    const portAssets = row.outputPorts.flatMap((op) => op.backingAssetId ?? []);
    const [names, reads, versions] = await Promise.all([
      this.names(allRefs),
      this.insights?.readsOf(portAssets, USAGE_DAYS * 2) ?? [],
      this.versionViews(row, sqlOf),
    ]);

    const outputPorts: DataProductOutputPortDto[] = [];
    const allInputPortDtos: DataProductInputPortDto[] = [];
    const drafts = new Map(
      ports.map((op) => [op.id, parsePortDraft(op.draft)]),
    );
    const consents = await this.consentViews(row, [
      ...row.inputPorts.flatMap((ip) => ip.sourceAssetId ?? []),
      ...[...drafts.values()].flatMap((draft) => draft?.inputs ?? []),
    ]);
    const workflows = await this.workflowPorts.views(ports);
    const assetNames = await this.assetNames([
      ...ports.flatMap((op) => [
        ...op.lineageInputs,
        ...(op.linkedAssetId ? [op.linkedAssetId] : []),
        ...(op.targetAssetId ? [op.targetAssetId] : []),
      ]),
    ]);

    for (const op of ports) {
      const floors =
        (op.backingAssetId ? floorMaps.get(op.backingAssetId) : undefined) ??
        new Map();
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
        consents,
        outputPortName: op.portName,
      });
      allInputPortDtos.push(...portInputs);
      const draft = drafts.get(op.id) ?? null;

      const catTable = op.backingAssetId
        ? catalogTableById.get(op.backingAssetId)
        : undefined;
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
        workflow: workflows.get(op.id) ?? null,
        external: externalView(
          op,
          drafts.get(op.id) ?? null,
          sqlOf,
          assetNames,
        ),
        backingAssetId: op.backingAssetId,
        isPublished: op.backingAssetId !== null,
        hasUnpublishedChanges: isChanged(op, row.versions),
        draft: draft
          ? {
              spec: draft.spec as unknown as Record<string, unknown>,
              sql: draft.sql,
              sqlEdited: draft.sqlEdited,
              version: op.draftVersion,
              inputs: await this.previewInputViews(draft.inputs, {
                tables: tables.tables,
                sources: tables.sources,
                groupCatalog: null,
                person,
                consents,
              }),
            }
          : null,
        sqlName: `products.${row.slug}.${op.portName}`,
        owningGroup: groupOf(op.owningGroupId, names),
        sqlDefinition: op.sqlDefinition,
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
        context: parseGuidance(op.context),
        createdAt: op.createdAt,
        updatedAt: op.updatedAt,
      });
    }

    const liveInputs = [
      ...new Set(ports.filter(isLive).flatMap((op) => op.inputs)),
    ];
    const settings = await this.prisma.instanceSettings.findUnique({
      where: { id: 1 },
      select: { certifiedNeedsGovernedInputs: true },
    });
    const certificationGate = evaluateCertificationGate({
      ownerUserRef: row.ownerUserRef,
      description: row.description,
      healthStatus: row.healthStatus,
      ports: ports.filter(isLive).map((op) => ({
        portName: op.portName,
        hasVerifiedLineage:
          op.inputs.length > 0 && op.inputs.every((id) => tableById.has(id)),
      })),
      requireGovernedInputs: settings?.certifiedNeedsGovernedInputs ?? false,
      ungovernedInputs: liveInputs
        .filter((id) => consents.get(id)?.kind === 'catalog_asset')
        .map((id) => tableById.get(id)?.sqlName ?? id),
      ...(sharesTables(row.buildKind)
        ? {
            externalWithoutLineage: ports
              .filter(
                (op) =>
                  isLive(op) &&
                  op.portType === 'external_table' &&
                  (op.lineageCoverage ?? 'none') === 'none',
              )
              .map((op) => `products.${row.slug}.${op.portName}`),
          }
        : {}),
    });

    const canEdit = person ? await this.mayEditProduct(row, person) : false;
    const canManage = person ? await this.mayManageProduct(row, person) : false;
    const canCertify = person ? await this.can('data_product.certify') : false;
    const canClaim =
      person !== undefined &&
      row.lifecycleStatus === 'proposed' &&
      person.groupIds.length > 0 &&
      (await this.can('data_product.publish'));

    return {
      usage: productUsage(portAssets, reads, USAGE_DAYS, new Date()),
      id: row.id,
      slug: row.slug,
      name: row.name,
      ...splitTerms(row.glossaryTerms),
      description: row.description,
      intendedAudience: row.intendedAudience,
      slaMetadata: (row.slaMetadata ?? {}) as DataProductSlaMetadataDto,
      context: parseGuidance(row.context),
      owner: {
        ref: row.ownerUserRef,
        name: names.get(row.ownerUserRef) ?? row.ownerUserRef,
      },
      stewards: row.stewardUserRefs.map((ref) => ({
        ref,
        name: names.get(ref) ?? ref,
      })),
      owningGroup: groupOf(row.owningGroupId, names),
      buildKind: buildKindOf(row.buildKind),
      lifecycleStatus: row.lifecycleStatus,
      badge: row.badge,
      promotedAt: row.promotedAt,
      certifiedAt: row.certifiedAt,
      currentVersion: row.currentVersion,
      healthStatus: row.healthStatus,
      healthSummary: parseHealthSummary(
        row.healthSummary,
        outputPorts.length,
        row.healthStatus,
      ),
      sqlGatewayOpen: row.sqlGatewayOpen,
      tags: row.tags,
      outputPortCount: outputPorts.length,
      inputPortCount: countInputs(
        allInputPortDtos.map((i) => i.assetId),
        ports,
      ),
      canQuery: outputPorts.some((op) => op.canQuery),
      sunset: sunsetView(row, await this.replacementsOf([row])),
      certification: certificationView(row),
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
      versions: versions.map(({ publishedBy, ...version }) => ({
        ...version,
        publishedBy: publishedBy
          ? { ref: publishedBy, name: names.get(publishedBy) ?? publishedBy }
          : null,
      })),
      metricCount: parseSemantics(row.semantics).metrics.length,
      unpublishedMetrics: canEdit ? this.unpublishedMetrics(row) : [],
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
      canClaim,
    };
  }

  // ── Pre-flight preview ──────────────────────────────────────────────────

  async previewPort(
    input: PreviewOutputPortDto,
  ): Promise<OutputPortPreviewDto> {
    const person = this.person();
    const product = input.dataProductId
      ? await this.findProductOrThrow(input.dataProductId)
      : null;
    const groupId =
      input.owningGroupId?.trim() || product?.owningGroupId || null;
    const buildKind =
      product?.buildKind ?? (input.external ? 'external' : 'live_sql');
    const definition = await this.portDefinition(buildKind, input);
    const taken =
      definition.workflow &&
      (await this.workflowPorts.takenProblem(definition.workflow, product?.id));
    const { prepared, inputs, problems, warnings } = await this.inspectPort(
      definition.sql,
      {
        product,
        owningGroupId: groupId,
        person,
        buildKind,
        external: definition.external,
        result: input.result,
      },
      input.existingPortId,
    );
    const floors = await this.catalog.floorsOf(prepared.columns, [
      ...prepared.inputIds,
      ...(prepared.external?.lineageInputs ?? []),
    ]);

    let breakingChanges: SchemaBreakingChangeSummary | null = null;
    if (input.existingPortId) {
      const existing = await this.prisma.dataProductOutputPort.findUnique({
        where: { id: input.existingPortId },
        select: { columns: true, backingAssetId: true },
      });
      if (existing?.backingAssetId) {
        breakingChanges = detectBreakingSchemaChanges(
          parseDatasetColumns(existing.columns),
          prepared.columns,
        );
      }
    }

    if (taken) problems.push(taken);

    const needsConsent = prepared.waitingFor.length > 0;
    return {
      columns: prepared.columns.map((c) =>
        this.columnView(c, floors.get(c.name), prepared.sqlOf),
      ),
      inputs,
      untraced: prepared.columns.filter((c) => !c.traced).map((c) => c.name),
      canPublish: problems.length === 0 && !needsConsent,
      needsConsent,
      problems,
      warnings,
      breakingChanges,
    };
  }

  // ── Create / Update Data Product ────────────────────────────────────────
  // There is no delete: a product is retired, which keeps its history.

  async create(
    principal: Principal,
    body: CreateDataProductDto,
  ): Promise<DataProductDto> {
    const person = this.person();
    const name = this.validateDisplayName(body.name, 'Data Product name');
    const slug = this.validateSlug(body.slug?.trim() || name, 'slug');
    const domains = await this.domains.resolve(body.domainIds);
    const about = await this.domains.terms(body.glossaryTermIds);
    const description = this.validateDescription(body.description);
    const intendedAudience = (body.intendedAudience ?? '')
      .trim()
      .slice(0, 1000);
    const owningGroupId = body.owningGroupId?.trim()
      ? this.validateGroupId(body.owningGroupId)
      : null;
    const tags = normalizeTags(body.tags);
    const buildKind = buildKindOf(body.buildKind);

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

    if (owningGroupId && !person.groupIds.includes(owningGroupId)) {
      throw new ForbiddenException('Pick an owning group you belong to.');
    }
    if (!owningGroupId && !(await this.can('data_product.view'))) {
      throw new ForbiddenException(
        'Proposing a Data Product needs the right to see Data Products here.',
      );
    }

    /** The first port as a draft: no SQL yet, no team yet, or not approved. */
    let initialDraft: {
      portName: string;
      displayName: string;
      description: string;
      draft: PortDraft;
    } | null = null;
    let preparedInitial: {
      portName: string;
      displayName: string;
      description: string;
      isRequiredForHealth: boolean;
      prepared: PreparedPort;
    } | null = null;
    // What the owners are asked about, also when the port waits for them.
    let initialUsage: PreparedPort['usage'] | undefined;
    let askOwners = false;
    let initialWorkflow: PortWorkflow | null = null;

    if (body.initialPort) {
      const portName = this.validateSlug(
        body.initialPort.portName?.trim() || 'main',
        'port name',
      );
      const displayName =
        body.initialPort.displayName?.trim() ||
        body.initialPort.portName?.trim() ||
        name;
      const portDescription = this.validateDescription(
        body.initialPort.description ?? description,
      );
      const definition = await this.portDefinition(buildKind, body.initialPort);
      initialWorkflow = await this.freeWorkflow(definition.workflow);
      const sql = definition.sql;
      const publish = Boolean(sql) && body.initialPort.publish !== false;
      askOwners = publish;
      if (owningGroupId && !publish) await this.assertMayPublish();
      const prepared =
        owningGroupId && publish
          ? await this.preparePort(sql, {
              product: null,
              owningGroupId,
              person,
              buildKind,
              external: definition.external,
              result: this.resultOf(body.initialPort.spec),
            })
          : null;
      initialUsage = prepared?.usage;
      if (prepared && !prepared.waitingFor.length) {
        preparedInitial = {
          portName,
          displayName,
          description: portDescription,
          isRequiredForHealth: body.initialPort.isRequiredForHealth ?? true,
          prepared,
        };
      } else {
        initialDraft = {
          portName,
          displayName,
          description: portDescription,
          draft: await this.portDraft({
            spec: body.initialPort.spec,
            sql,
            sqlEdited: Boolean(sql),
            external: definition.external,
          }),
        };
      }
    } else if (owningGroupId) {
      await this.assertMayPublish();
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
          description,
          intendedAudience,
          slaMetadata: (body.slaMetadata ?? {}) as Prisma.InputJsonValue,
          context: parseGuidance(body.context) as Prisma.InputJsonValue,
          ownerUserRef: person.actorRef,
          stewardUserRefs: [],
          owningGroupId,
          buildKind,
          lifecycleStatus: !owningGroupId
            ? 'proposed'
            : preparedInitial
              ? 'active'
              : 'draft',
          badge: 'none',
          currentVersion: preparedInitial ? '1.0.0' : UNRELEASED,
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

      await tx.dataProductGlossaryTerm.createMany({
        data: termLinks(
          productId,
          domains.map((d) => d.id),
          about.map((t) => t.id),
        ),
      });

      if (initialDraft) {
        await tx.dataProductOutputPort.create({
          data: draftPortData({
            dataProductId: productId,
            owningGroupId,
            actorRef,
            buildKind,
            ...initialDraft,
          }),
        });
      }

      if (preparedInitial && owningGroupId) {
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
      if (initialWorkflow) {
        await this.workflowPorts.claim(tx, productId, [initialWorkflow]);
        await tx.dataProductOutputPort.updateMany({
          where: { dataProductId: productId },
          data: workflowFields(initialWorkflow),
        });
      }

      if (preparedInitial && initialPortId) {
        await tx.dataProductVersion.create({
          data: firstVersionData(
            productId,
            {
              id: initialPortId,
              portName: preparedInitial.portName,
              displayName: preparedInitial.displayName,
              description: preparedInitial.description,
              prepared: preparedInitial.prepared,
            },
            actorRef,
          ),
        });
      }
    });

    const consentProduct: ConsentProduct = {
      id: productId,
      slug,
      name,
      ownerUserRef: person.actorRef,
      stewardUserRefs: [],
      owningGroupId,
    };
    const draftInputs = initialDraft?.draft.inputs ?? [];
    if (owningGroupId) {
      // SQL handed over for publishing asks the owners at once; a started
      // canvas only writes down what needs no question.
      await this.consents.record(
        consentProduct,
        preparedInitial?.prepared.inputIds ?? draftInputs,
        person,
        {
          ask: askOwners && Boolean(initialDraft),
          usage: initialUsage,
        },
      );
    }

    if (preparedInitial && initialBackingAssetId) {
      await this.writeLineage(
        initialBackingAssetId,
        source.id,
        preparedInitial.prepared,
      );
      await this.writeResultNotes(
        initialBackingAssetId,
        preparedInitial.prepared.notes,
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
      owningGroupId ? 'data-products.create' : 'data-products.propose',
      productId,
      `products.${slug}`,
      [
        { field: 'name', to: name },
        { field: 'domains', to: domainNames(domains) },
        { field: 'owningGroup', to: owningGroupId },
        ...(preparedInitial || initialDraft
          ? [
              {
                field: 'initialPort',
                to: (preparedInitial ?? initialDraft)!.portName,
              },
            ]
          : []),
      ],
      preparedInitial?.prepared.inputIds ?? draftInputs,
      initialBackingAssetId ? [initialBackingAssetId] : [],
      source.id,
    );

    void this.events?.record({
      type: owningGroupId ? 'data_product.created' : 'data_product.proposed',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: productId, name },
      data: {
        dataProductId: productId,
        slug,
        domains: domains.map((d) => d.term),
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
    const linked =
      body.domainIds !== undefined || body.glossaryTermIds !== undefined
        ? splitTerms(
            await this.prisma.dataProductGlossaryTerm.findMany({
              where: { dataProductId: row.id },
              ...TERM_LINKS,
            }),
          )
        : null;
    const domains =
      body.domainIds !== undefined
        ? await this.domains.resolve(body.domainIds)
        : (linked?.domains ?? []);
    if (linked && domainNames(domains) !== domainNames(linked.domains)) {
      changes.push({
        field: 'domains',
        from: domainNames(linked.domains),
        to: domainNames(domains),
      });
    }
    const about =
      body.glossaryTermIds !== undefined
        ? await this.domains.terms(body.glossaryTermIds)
        : (linked?.glossaryTerms ?? []);
    if (linked && domainNames(about) !== domainNames(linked.glossaryTerms)) {
      changes.push({
        field: 'glossaryTerms',
        from: domainNames(linked.glossaryTerms),
        to: domainNames(about),
      });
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
    if (body.context !== undefined) {
      updates.context = parseGuidance(body.context) as Prisma.InputJsonValue;
      changes.push({ field: 'context', to: 'updated' });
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
      if (row.lifecycleStatus === 'proposed') {
        throw new BadRequestException('Claim the proposal for a group first.');
      }
      // The product reads as its team: handing it to a group you are not in
      // would lend you that group's access.
      if (
        next !== row.owningGroupId &&
        !person.groupIds.includes(next) &&
        !(await this.can('data_product.manage'))
      ) {
        throw new ForbiddenException('Pick an owning group you belong to.');
      }
      await this.consents.assertGroupChange(row, next, person);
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
      if (
        updates.owningGroupId !== undefined &&
        row.owningGroupId &&
        updates.owningGroupId !== row.owningGroupId
      ) {
        // Every port runs as the product's team, older versions too.
        await tx.dataProductOutputPort.updateMany({
          where: { dataProductId: row.id },
          data: { owningGroupId: updates.owningGroupId as string },
        });
      }
      if (linked) {
        await tx.dataProductGlossaryTerm.deleteMany({
          where: { dataProductId: row.id },
        });
        await tx.dataProductGlossaryTerm.createMany({
          data: termLinks(
            row.id,
            domains.map((d) => d.id),
            about.map((t) => t.id),
          ),
        });
      }
    });

    if (
      body.sqlGatewayOpen !== undefined &&
      body.sqlGatewayOpen !== row.sqlGatewayOpen
    ) {
      await this.syncSqlGatewayExposure(row.id, body.sqlGatewayOpen);
    }
    if (
      updates.owningGroupId !== undefined &&
      updates.owningGroupId !== row.owningGroupId
    ) {
      // Approvals were given to the team before: their owners are asked
      // about the new one, unless it may answer for the table itself.
      const inputs = [
        ...new Set(row.outputPorts.filter(isLive).flatMap((op) => op.inputs)),
      ];
      if (inputs.length) {
        await this.consents.record(
          { ...row, owningGroupId: updates.owningGroupId as string },
          inputs,
          person,
          { ask: true },
        );
      }
      await this.reconcileProductAccess(row.id);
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
    const definition = await this.portDefinition(row.buildKind, body);
    const workflow = await this.freeWorkflow(definition.workflow, row.id);
    const sql = definition.sql;
    const publish = Boolean(sql) && body.publish !== false;
    const owningGroupId = this.portTeam(row, body.owningGroupId);
    const displayName = body.displayName?.trim() || portName;
    const description = this.validateDescription(body.description);
    const prepared =
      publish && owningGroupId
        ? await this.preparePort(sql, {
            product: row,
            owningGroupId,
            person,
            buildKind: row.buildKind,
            external: definition.external,
            result: this.resultOf(body.spec),
          })
        : null;

    if (!prepared || prepared.waitingFor.length || !owningGroupId) {
      const draft = await this.portDraft({
        spec: body.spec,
        sql,
        sqlEdited: Boolean(sql),
        external: definition.external,
      });
      const actorRef = this.actors.current().ref ?? person.actorRef;
      const data = draftPortData({
        dataProductId: row.id,
        portName,
        displayName,
        description,
        owningGroupId,
        draft,
        context: body.context,
        sampleQueries: body.sampleQueries,
        actorRef,
        buildKind: row.buildKind,
      });
      await this.prisma.$transaction(async (tx) => {
        if (workflow) await this.workflowPorts.claim(tx, row.id, [workflow]);
        await tx.dataProductOutputPort.create({
          data: { ...data, ...(workflow ? workflowFields(workflow) : {}) },
        });
      });
      if (owningGroupId) {
        await this.consents.record(row, draft.inputs, person, {
          ask: publish,
          usage: prepared?.usage,
        });
      }
      this.recordAudit(
        'data-products.output-port.draft',
        row.id,
        `products.${row.slug}.${portName}`,
        [{ field: 'outputPort', to: portName }],
        draft.inputs,
      );
      return this.get(row.id);
    }

    await this.release(principal, row, person, {
      changes: [
        {
          port: null,
          portName,
          displayName,
          description,
          owningGroupId,
          isRequiredForHealth: body.isRequiredForHealth ?? true,
          sampleQueries: body.sampleQueries ?? [],
          context: body.context,
          prepared,
        },
      ],
      changeSummary: `Added Output Port "${portName}".`,
    });
    return this.get(row.id);
  }

  /** The workflow behind a port, unless it builds another product already. */
  private async freeWorkflow(
    workflow: PortWorkflow | null | undefined,
    productId?: string,
  ): Promise<PortWorkflow | null> {
    if (!workflow) return null;
    await this.workflowPorts.assertFree(workflow, productId);
    return workflow;
  }

  /** The port says which workflow builds its table, or that none does. */
  private async linkWorkflow(
    productId: string,
    portId: string,
    workflow: PortWorkflow | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (workflow) await this.workflowPorts.claim(tx, productId, [workflow]);
      await tx.dataProductOutputPort.updateMany({
        where: { id: portId, backingAssetId: null },
        data: workflowFields(workflow),
      });
    });
  }

  /**
   * The ports of a release whose table comes from another workflow than they
   * say, or that say none: readers must see who builds what they read.
   */
  private async changedWorkflows(
    buildKind: string,
    changes: readonly (PortRelease & { id: string })[],
    restores: boolean,
  ): Promise<Map<string, PortWorkflow | null>> {
    const out = new Map<string, PortWorkflow | null>();
    for (const { id, port, prepared } of changes) {
      const table = prepared.external?.targetAssetId;
      const workflow = table && (await this.workflowPorts.behind(table));
      if (workflow === undefined || workflow === '') continue;
      if (port && !restores) {
        this.workflowPorts.assertSameTable(buildKind, port, workflow);
      }
      if (!sameLink(port, workflow)) out.set(id, workflow);
    }
    return out;
  }

  /** Readers get another version now: they, and downstream teams, hear. */
  private async announceMainVersion(
    row: { id: string; name: string; slug: string },
    version: string,
    previous: string | null,
    options: {
      kept: boolean;
      actorRef: string | null;
      /** A port of the version before, to say where it is read now. */
      portName: string | null;
    },
  ): Promise<void> {
    await this.notifier.dataProductMainVersion({
      dataProductId: row.id,
      dataProductName: row.name,
      version,
      previous,
      previousAddress:
        options.kept && previous && options.portName
          ? `products.${row.slug}.${versionPortName(options.portName, previous)}`
          : null,
      actorRef: options.actorRef,
    });
    void this.events?.record({
      type: 'data_product.main_version_changed',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: { dataProductId: row.id, slug: row.slug, version, previous },
    });
  }

  /**
   * Give readers something else: changed or added ports, one port less, or an
   * earlier version again. Whatever `products.<slug>.<port>` returns is always
   * a version, so this is the only way to change it. The version it replaces
   * is retired, or kept at its own address (`<port>_v1_0_0`).
   */
  private async release(
    principal: Principal,
    row: ProductRow,
    person: ClsPerson,
    input: ReleaseInput,
  ): Promise<string> {
    const { changes, removed, restore } = input;
    const semantics = this.semanticsAfter(row, input);
    const source = await this.systemSource();
    const actorRef = this.actors.current().ref ?? person.actorRef;
    const versions = await this.prisma.dataProductVersion.findMany({
      where: { dataProductId: row.id },
    });
    const main = versions.find((v) => v.version === row.currentVersion);
    const live = row.outputPorts.filter(isPort).filter(isLive);
    const changedIds = new Set(changes.map((change) => change.port?.id));
    const metricsBump = input.semantics
      ? compareSemantics(parseSemantics(row.semantics), input.semantics).bump
      : null;
    const breaking =
      Boolean(removed) ||
      metricsBump === 'major' ||
      changes.some(
        ({ port, prepared }) =>
          port &&
          isLive(port) &&
          detectBreakingSchemaChanges(
            parseDatasetColumns(port.columns),
            prepared.columns,
          ).breaking,
      );
    // A breaking change never moves readers by itself (design 2026-12-19):
    // it is served next to the main version until the owner makes it main.
    const makeMain = !main || (input.makeMain ?? !breaking);
    const version =
      restore?.version ??
      nextVersion(
        versions.map((v) => v.version),
        breaking
          ? 'major'
          : input.semantics
            ? higherBump(input.bump ?? 'patch', metricsBump ?? 'patch')
            : (input.bump ?? 'minor'),
      );

    // First the answers, then the ports: a reader must never find one refused.
    const before = new Set(live.flatMap((op) => op.inputs));
    const newUngoverned: string[] = [];
    for (const { prepared } of changes) {
      const states = await this.consents.record(
        row,
        prepared.inputIds,
        person,
        {
          ask: false,
          usage: prepared.usage,
        },
      );
      for (const [id, state] of states) {
        if (state.kind === 'catalog_asset' && !before.has(id)) {
          newUngoverned.push(prepared.sqlOf.get(id) ?? id);
        }
      }
    }
    const unchanged = live.filter(
      (op) => !changedIds.has(op.id) && op.id !== removed?.id,
    );
    const copies =
      !makeMain || input.previous === 'keep'
        ? await this.releasesOf(live)
        : new Map<string, PortRelease>();
    const withIds = changes.map((change) => ({
      ...change,
      id: change.port?.id ?? randomUUID(),
    }));
    const workflows = await this.changedWorkflows(
      row.buildKind,
      withIds,
      Boolean(restore),
    );
    const snapshot = versionSnapshot([
      ...unchanged.map((op) =>
        snapshotOf({
          id: op.id,
          portName: op.portName,
          displayName: op.displayName,
          description: op.description,
          revision: op.revision,
          sql: op.sqlDefinition,
          columns: parseDatasetColumns(op.columns),
          inputs: op.inputs,
        }),
      ),
      ...withIds.map((change) =>
        snapshotOf({
          id: change.id,
          portName: change.portName,
          displayName: change.displayName,
          description: change.description,
          revision:
            change.port && isLive(change.port) ? change.port.revision + 1 : 1,
          sql: change.prepared.sqlDefinition,
          columns: change.prepared.columns,
          inputs: change.prepared.inputIds,
        }),
      ),
    ]);

    const context = { row, person, actorRef, sourceId: source.id };
    const now = new Date();
    const tables = await this.prisma
      .$transaction(async (tx) => {
        const out: ReleasedTable[] = [];
        await this.workflowPorts.claim(
          tx,
          row.id,
          [...workflows.values()].filter((workflow) => workflow !== null),
        );
        if (makeMain && main && main.version !== version) {
          if (input.previous === 'keep') {
            out.push(
              ...(await this.keepVersionTx(tx, context, main, [
                ...copies.values(),
              ])),
            );
          } else {
            await this.retireVersionTx(tx, row, main);
          }
          await tx.dataProductVersion.update({
            where: { id: main.id },
            data: {
              mainUntil: now,
              status: input.previous === 'keep' ? 'served' : 'retired',
            },
          });
        }
        if (makeMain) {
          for (const change of withIds) {
            if (change.port && isLive(change.port)) {
              await this.applyPortTx(tx, row, change.port, {
                prepared: change.prepared,
                owningGroupId: change.owningGroupId,
                draft: change.draft,
                actorRef,
              });
              out.push({
                backingAssetId: change.port.backingAssetId,
                prepared: change.prepared,
                isNew: false,
              });
              continue;
            }
            const { backingAssetId } = await this.insertOutputPortTx(tx, {
              ...change,
              portId: change.id,
              launchesDraft: change.port !== null,
              productId: row.id,
              slug: row.slug,
              sourceId: source.id,
              person,
              actorRef,
            });
            out.push({
              backingAssetId,
              prepared: change.prepared,
              isNew: true,
            });
          }
          for (const [id, workflow] of workflows) {
            await tx.dataProductOutputPort.update({
              where: { id },
              data: workflowFields(workflow),
            });
          }
          if (removed) {
            await tx.dataProductOutputPort.delete({
              where: { id: removed.id },
            });
            await tx.edge.deleteMany({
              where: { toType: 'asset', toId: removed.backingAssetId },
            });
            await tx.asset.delete({ where: { id: removed.backingAssetId } });
          }
        }
        const served = restore
          ? await tx.dataProductVersion.update({
              where: { id: restore.id },
              data: { status: 'served', mainSince: now, mainUntil: null },
            })
          : await tx.dataProductVersion.create({
              data: {
                dataProductId: row.id,
                version,
                status: 'served',
                mainSince: makeMain ? now : null,
                changeSummary: (input.changeSummary ?? '')
                  .trim()
                  .slice(0, 2000),
                portsSnapshot: snapshot,
                semanticsSnapshot: jsonOf(semantics),
                publishedBy: actorRef,
              },
            });
        if (!makeMain) {
          out.push(
            ...(await this.keepVersionTx(tx, context, served, [
              ...unchanged.map((op) => copies.get(op.id)!),
              ...changes,
            ])),
          );
        }
        await tx.dataProduct.update({
          where: { id: row.id },
          data: {
            ...(row.lifecycleStatus === 'draft'
              ? { lifecycleStatus: 'active' }
              : {}),
            ...(makeMain
              ? { currentVersion: version, semantics: jsonOf(semantics) }
              : {}),
            updatedBy: actorRef,
          },
        });
        return out;
      })
      .catch((error: unknown) => {
        throw isTaken(error)
          ? new ConflictException(
              'Someone else just published this Data Product, or one of its ports already has that address. Reload it and try again.',
            )
          : error;
      });

    await this.afterRelease(principal, row, source.id, tables);
    if (makeMain && main && main.version !== version) {
      await this.announceMainVersion(row, version, main.version, {
        kept: input.previous === 'keep',
        actorRef,
        portName: live[0]?.portName ?? null,
      });
    }
    await this.requireRecertification(row.id, {
      majorVersion:
        makeMain && main && majorOf(version) > majorOf(main.version)
          ? version
          : null,
      newUngovernedInputs: [...new Set(newUngoverned)],
      // The certification gate asks for known lineage: a port published
      // without it takes the badge back until someone certifies again.
      unknownLineagePorts: changes
        .filter((c) => c.prepared.external?.lineageCoverage === 'none')
        .map((c) => c.portName),
    });
    if (makeMain) {
      // The release stands, whatever becomes of its description.
      await this.exportOdps(row.id, version)
        .then(({ manifest }) =>
          this.prisma.dataProductVersion.update({
            where: {
              dataProductId_version: { dataProductId: row.id, version },
            },
            data: { odpsManifest: manifest as Prisma.InputJsonValue },
          }),
        )
        .catch((error: unknown) =>
          this.logger.warn(
            `Could not store the ODPS manifest of ${row.slug} ${version}: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
    }

    this.tellRelease(row, source.id, withIds, tables);
    this.recordAudit(
      restore ? 'data-products.version.main' : 'data-products.version.publish',
      row.id,
      `products.${row.slug}`,
      [
        {
          field: 'version',
          from: main?.version ?? null,
          to: version,
        },
      ],
      [],
    );
    if (!restore) {
      void this.events?.record({
        type: 'data_product.version_published',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: {
          dataProductId: row.id,
          version,
          changeSummary: input.changeSummary ?? '',
        },
      });
    }
    if (input.semantics) {
      void this.events?.record({
        type: 'data_product.metrics_published',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: {
          dataProductId: row.id,
          version,
          main: makeMain,
          metrics: input.semantics.metrics.map(({ name, label }) => ({
            name,
            label,
          })),
        },
      });
    }
    for (const change of withIds) {
      const before = change.port?.inputs ?? [];
      const added = change.prepared.inputIds.filter(
        (id) => !before.includes(id),
      );
      if (!added.length) continue;
      await this.tellInputOwners(
        added,
        row.id,
        row.name,
        `products.${row.slug}.${change.portName}`,
        new Map(),
      );
    }
    return version;
  }

  /**
   * The metrics that go with a release. Ports may not leave broken ones
   * behind (docs/prd/semantic_layer/01 §5): it is refused, naming them,
   * unless the owner lets them go. A version that comes back brings its own.
   */
  private semanticsAfter(row: ProductRow, input: ReleaseInput) {
    if (input.semantics) return input.semantics;
    const { restore } = input;
    const current = parseSemantics(
      restore ? restore.semanticsSnapshot : row.semantics,
    );
    const { before, after } = portsAround(row, input);
    const broken = brokenBy(
      current,
      restore
        ? parseVersionPorts(restore.portsSnapshot).map(semanticPortOf)
        : before,
      after,
    );
    if (
      (broken.metrics.length || broken.links.length) &&
      !restore &&
      input.metrics !== 'drop_broken'
    ) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'METRICS_WOULD_BREAK',
        message: `This would break ${[
          ...broken.metrics.map((metric) => metric.label || metric.name),
          ...broken.links.map((link) => link.name || 'a link between tables'),
        ].join(
          ', ',
        )}. Change them in Metrics and publish that first, or remove them with this version.`,
        metrics: broken.metrics.map(({ id, name, label }) => ({
          id,
          name,
          label,
        })),
        links: broken.links.map(({ id, name }) => ({ id, name })),
      });
    }
    return withoutBroken(current, broken, after);
  }

  /** Publish checked metrics as a version (ProductSemanticsService asks). */
  async releaseSemantics(
    row: ProductRow,
    person: ClsPerson,
    input: Pick<
      ReleaseInput,
      'bump' | 'changeSummary' | 'previous' | 'makeMain'
    > & { semantics: ProductSemantics },
  ): Promise<string> {
    this.assertReleasable(row);
    return this.release(this.currentPrincipal(), row, person, {
      ...input,
      changes: [],
    });
  }

  /** Live ports as they are, to be copied without asking anything again. */
  private async releasesOf(
    ports: readonly (PortRow & { backingAssetId: string })[],
  ): Promise<Map<string, PortRelease>> {
    if (!ports.length) return new Map();
    const [inputs, tables] = await Promise.all([
      this.prisma.dataProductInputPort.findMany({
        where: {
          outputPortId: { in: ports.map((op) => op.id) },
          derivationMode: 'auto_derived',
        },
      }),
      this.catalog.tables(),
    ]);
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    return new Map(
      ports.map((op) => [
        op.id,
        portRelease(op, op.owningGroupId ?? '', {
          sqlDefinition: op.sqlDefinition ?? '',
          inputIds: op.inputs,
          inputKinds: new Map(
            inputs
              .filter((ip) => ip.outputPortId === op.id && ip.sourceAssetId)
              .map((ip) => [
                ip.sourceAssetId!,
                {
                  kind: ip.inputKind as PortInputKind,
                  ...(ip.upstreamOutputPortId
                    ? { upstreamPortId: ip.upstreamOutputPortId }
                    : {}),
                },
              ]),
          ),
          inputNames: op.inputs.map((id) => sqlOf.get(id) ?? id),
          columns: parseDatasetColumns(op.columns),
          lineage: (op.lineage ?? []) as unknown as DescribedLineage[],
          sqlOf,
          waitingFor: [],
          // Copied as they are: nothing is asked again for them.
          usage: new Map(),
        }),
      ]),
    );
  }

  /** Serve a version at its own address, next to the main one. */
  private async keepVersionTx(
    tx: Prisma.TransactionClient,
    context: {
      row: ProductRow;
      person: ClsPerson;
      actorRef: string;
      sourceId: string;
    },
    version: Pick<VersionRow, 'id' | 'version'>,
    ports: readonly PortRelease[],
  ): Promise<ReleasedTable[]> {
    const { row, person, actorRef, sourceId } = context;
    const copies = row.outputPorts.filter((op) => op.versionId === version.id);
    const out: ReleasedTable[] = [];
    for (const port of ports) {
      const portName = versionPortName(port.portName, version.version);
      if (portName.length > SLUG_MAX) {
        throw new BadRequestException(
          `"${portName}" is too long for an address. Retire the version instead, or rename the Output Port.`,
        );
      }
      const copy = copies.find((op) => op.portName === portName);
      if (copy && isLive(copy)) {
        await this.applyPortTx(tx, row, copy, {
          prepared: port.prepared,
          owningGroupId: port.owningGroupId,
          actorRef,
        });
        if (port.port?.backingAssetId) {
          await this.renewProtectionTx(
            tx,
            port.port.backingAssetId,
            copy.backingAssetId,
          );
        }
        out.push({
          backingAssetId: copy.backingAssetId,
          prepared: port.prepared,
          isNew: false,
        });
        continue;
      }
      const { backingAssetId } = await this.insertOutputPortTx(tx, {
        portName,
        displayName: port.displayName,
        description: port.description,
        owningGroupId: port.owningGroupId,
        isRequiredForHealth: port.isRequiredForHealth,
        prepared: port.prepared,
        context: port.port?.context ?? port.context,
        sqlGatewayOverride: port.port?.sqlGatewayOverride ?? null,
        protectedLike: port.port?.backingAssetId ?? null,
        versionId: version.id,
        productId: row.id,
        slug: row.slug,
        sourceId,
        person,
        actorRef,
      });
      out.push({ backingAssetId, prepared: port.prepared, isNew: true });
    }
    return out;
  }

  /** Close the addresses of a version: its tables stay, unreadable. */
  private async retireVersionTx(
    tx: Prisma.TransactionClient,
    row: ProductRow,
    version: Pick<VersionRow, 'id' | 'version'>,
  ): Promise<void> {
    for (const copy of row.outputPorts.filter(
      (op) => op.versionId === version.id,
    )) {
      if (!isLive(copy)) continue;
      await tx.asset.update({
        where: { id: copy.backingAssetId },
        data: {
          metadata: this.outputPortAssetMetadata({
            productId: row.id,
            slug: row.slug,
            portId: copy.id,
            backingAssetId: copy.backingAssetId,
            portName: copy.portName,
            columns: parseDatasetColumns(copy.columns),
            retiredVersion: version.version,
          }),
        },
      });
    }
  }

  /** Put another definition behind the table readers already query. */
  private async applyPortTx(
    tx: Prisma.TransactionClient,
    row: Pick<ProductRow, 'id' | 'slug'>,
    port: PortRow & { backingAssetId: string },
    next: {
      prepared: PreparedPort;
      owningGroupId: string;
      draft?: PortDraft;
      actorRef: string;
    },
  ): Promise<void> {
    const { prepared } = next;
    await tx.dataProductOutputPort.update({
      where: { id: port.id },
      data: {
        owningGroupId: next.owningGroupId,
        revision: { increment: 1 },
        sqlDefinition: prepared.sqlDefinition,
        publishHeld: null,
        ...(next.draft
          ? {
              draft: next.draft as unknown as Prisma.InputJsonValue,
              draftVersion: { increment: 1 },
            }
          : {}),
        inputs: prepared.inputIds,
        ...externalPortFields(prepared),
        columns: prepared.columns as unknown as Prisma.InputJsonValue,
        lineage: prepared.lineage as unknown as Prisma.InputJsonValue,
        unavailableAt: null,
        unavailableWhy: null,
        runtimeStatus: 'ok',
        updatedBy: next.actorRef,
      },
    });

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
      existingInputs.flatMap((ip) => ip.sourceAssetId ?? []),
    );
    await this.createInputPortsTx(tx, row.id, port.id, {
      ...prepared,
      inputIds: prepared.inputIds.filter((id) => !existingByAsset.has(id)),
    });

    await tx.asset.update({
      where: { id: port.backingAssetId },
      data: {
        checksum: checksum(prepared.sqlDefinition),
        status: 'UPDATED',
        metadata: this.outputPortAssetMetadata({
          productId: row.id,
          slug: row.slug,
          portId: port.id,
          backingAssetId: port.backingAssetId,
          portName: port.portName,
          columns: prepared.columns,
          portType: externalPortFields(prepared).portType,
        }),
      },
    });
  }

  /** What a port reads, with the owners' blocks that already hold for it. */
  private async createInputPortsTx(
    tx: Prisma.TransactionClient,
    productId: string,
    outputPortId: string,
    prepared: Pick<PreparedPort, 'inputIds' | 'inputKinds'>,
  ): Promise<void> {
    const activeBlocks = await this.activeBlocksForInputs(
      tx,
      productId,
      prepared.inputIds,
    );
    for (const inputId of prepared.inputIds) {
      const meta = prepared.inputKinds.get(inputId);
      const block = activeBlocks.get(inputId);
      await tx.dataProductInputPort.create({
        data: {
          dataProductId: productId,
          outputPortId,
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
  }

  /**
   * A version's own table starts out governed like the port it came from:
   * the same owners, column masks and row rules, or it would show what the
   * port hides.
   */
  private async copyProtectionTx(
    tx: Prisma.TransactionClient,
    fromAssetId: string,
    toAssetId: string,
  ): Promise<void> {
    const [roles, about, columns, rows] = await Promise.all([
      tx.governanceRole.findMany({
        where: { scopeType: 'ASSET', scopeId: fromAssetId, dateOut: null },
      }),
      tx.assetGovernance.findUnique({ where: { assetId: fromAssetId } }),
      tx.assetColumnAnnotation.findMany({ where: { assetId: fromAssetId } }),
      tx.assetRowPolicy.findUnique({
        where: { assetId: fromAssetId },
        include: { rules: true },
      }),
    ]);
    if (roles.length) {
      await tx.governanceRole.createMany({
        data: roles.map(({ role, principalRef, assignedBy }) => ({
          scopeType: 'ASSET' as const,
          scopeId: toAssetId,
          role,
          principalRef,
          assignedBy,
        })),
      });
    }
    if (about) {
      await tx.assetGovernance.create({
        data: { ...about, assetId: toAssetId },
      });
    }
    if (columns.length) {
      await tx.assetColumnAnnotation.createMany({
        data: columns.map((column) => ({ ...column, assetId: toAssetId })),
      });
    }
    if (rows) await this.copyRowsTx(tx, rows, toAssetId);
  }

  /**
   * A version that comes back hides what the port hides by now, not only what
   * it hid when the version was last served. What is hidden on the version's
   * own table stays hidden.
   */
  private async renewProtectionTx(
    tx: Prisma.TransactionClient,
    fromAssetId: string,
    toAssetId: string,
  ): Promise<void> {
    const [columns, own, rows] = await Promise.all([
      tx.assetColumnAnnotation.findMany({
        where: {
          assetId: fromAssetId,
          // Either decides what people see of the column.
          OR: [{ access: { not: null } }, { classification: { not: null } }],
        },
      }),
      tx.assetColumnAnnotation.findMany({ where: { assetId: toAssetId } }),
      tx.assetRowPolicy.findUnique({
        where: { assetId: fromAssetId },
        include: { rules: true },
      }),
    ]);
    const hidden = new Set(
      own
        .filter(
          (c) =>
            c.access === 'hide' ||
            (c.access === null && c.classification === 'secret'),
        )
        .map((c) => c.columnName),
    );
    const renewed = columns.filter((c) => !hidden.has(c.columnName));
    if (renewed.length) {
      await tx.assetColumnAnnotation.deleteMany({
        where: {
          assetId: toAssetId,
          columnName: { in: renewed.map((c) => c.columnName) },
        },
      });
      await tx.assetColumnAnnotation.createMany({
        data: renewed.map((column) => ({ ...column, assetId: toAssetId })),
      });
    }
    if (rows) {
      await tx.assetRowRule.deleteMany({ where: { assetId: toAssetId } });
      await tx.assetRowPolicy.deleteMany({ where: { assetId: toAssetId } });
      await this.copyRowsTx(tx, rows, toAssetId);
    }
  }

  private async copyRowsTx(
    tx: Prisma.TransactionClient,
    rows: Prisma.AssetRowPolicyGetPayload<{ include: { rules: true } }>,
    toAssetId: string,
  ): Promise<void> {
    await tx.assetRowPolicy.create({
      data: { assetId: toAssetId, updatedBy: rows.updatedBy },
    });
    if (!rows.rules.length) return;
    await tx.assetRowRule.createMany({
      data: rows.rules.map((rule) => ({
        assetId: toAssetId,
        principalRef: rule.principalRef,
        conditions: rule.conditions as Prisma.InputJsonValue,
        createdBy: rule.createdBy,
        updatedBy: rule.updatedBy,
      })),
    });
  }

  /**
   * The descriptions and terms of the result table go to the port's column
   * notes, where its contract, the catalog, MCP and SQL clients read them.
   * Only those two fields change; a term deleted meanwhile is left out.
   */
  private async writeResultNotes(
    assetId: string,
    notes: PreparedPort['notes'],
  ): Promise<void> {
    if (!notes?.length) return;
    const termIds = [
      ...new Set(notes.flatMap((n) => (n.termId ? [n.termId] : []))),
    ];
    const known = termIds.length
      ? new Set(
          (
            await this.prisma.glossaryTerm.findMany({
              where: { id: { in: termIds } },
              select: { id: true },
            })
          ).map((t) => t.id),
        )
      : new Set<string>();
    const updatedBy = this.actors.current().ref ?? null;
    for (const note of notes) {
      const data = {
        ...(note.description ? { description: note.description } : {}),
        ...(note.termId && known.has(note.termId)
          ? { termId: note.termId }
          : {}),
        updatedBy,
      };
      if (!data.description && !data.termId) continue;
      await this.prisma.assetColumnAnnotation.upsert({
        where: {
          assetId_columnName: { assetId, columnName: note.columnName },
        },
        create: { ...data, assetId, columnName: note.columnName },
        update: data,
      });
    }
  }

  /** Lineage, grants and SQL connections of the tables readers got. */
  private async afterRelease(
    principal: Principal,
    row: ProductRow,
    sourceId: string,
    tables: readonly ReleasedTable[],
  ): Promise<void> {
    for (const table of tables) {
      await this.writeLineage(table.backingAssetId, sourceId, table.prepared);
      await this.writeResultNotes(table.backingAssetId, table.prepared.notes);
    }
    this.catalog.invalidate();

    const added = tables.filter((table) => table.isNew);
    if (added.length) {
      // Who may read the product may read every table of it.
      const grants = await this.prisma.dataProductGrant.findMany({
        where: { dataProductId: row.id },
      });
      for (const grant of grants) {
        for (const table of added) {
          await this.compileGrantToPort(principal, grant, table.backingAssetId);
        }
      }
      if (
        row.sqlGatewayOpen ||
        row.outputPorts.some((op) => op.sqlGatewayOverride)
      ) {
        await this.syncSqlGatewayExposure(row.id, row.sqlGatewayOpen);
      }
    }
    await this.recomputeHealth(row.id);
  }

  private tellRelease(
    row: ProductRow,
    sourceId: string,
    changes: readonly (PortRelease & { id: string })[],
    tables: readonly ReleasedTable[],
  ): void {
    for (const change of changes) {
      const sqlName = `products.${row.slug}.${change.portName}`;
      const isNew = !change.port || !isLive(change.port);
      const assetId = tables.find(
        (table) => table.prepared === change.prepared,
      )?.backingAssetId;
      const revision = isNew ? 1 : (change.port?.revision ?? 0) + 1;
      this.recordAudit(
        isNew
          ? 'data-products.output-port.create'
          : 'data-products.output-port.update',
        row.id,
        sqlName,
        isNew
          ? [
              { field: 'outputPort', to: change.portName },
              { field: 'inputs', to: change.prepared.inputNames.join(', ') },
            ]
          : [
              {
                field: 'revision',
                from: String(change.port?.revision),
                to: String(revision),
              },
            ],
        change.prepared.inputIds,
        assetId ? [assetId] : [],
        sourceId,
      );
      void this.events?.record({
        type: isNew
          ? 'data_product.output_port_added'
          : 'data_product.output_port_updated',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: {
          dataProductId: row.id,
          outputPortId: change.id,
          portName: change.portName,
          ...(isNew ? { sqlName } : { revision }),
        },
      });
    }
  }

  async updateOutputPort(
    productId: string,
    portId: string,
    body: UpdateOutputPortDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const port = row.outputPorts.find((op) => op.id === portId && isPort(op));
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

    const live = isLive(port) ? port : null;
    // A port runs as its product's team (older ports are moved here).
    const nextOwningGroupId =
      this.portTeam(row, body.owningGroupId) ?? port.owningGroupId;
    const given =
      body.sqlDefinition !== undefined || body.external !== undefined
        ? await this.portDefinition(row.buildKind, body)
        : null;
    const nextSql = given ? this.validateSql(given.sql) : port.sqlDefinition;
    const externalChanged =
      given?.external != null &&
      ((given.external.transformationUrl ?? null) !==
        (port.transformationUrl ?? null) ||
        (given.external.linkedAssetId ?? null) !==
          (port.linkedAssetId ?? null));
    if (!live && given) {
      throw new BadRequestException(
        'This Output Port is a draft: save its draft, then publish it.',
      );
    }
    if (given?.external) {
      this.workflowPorts.assertSameTable(row.buildKind, port, given.workflow);
      await this.freeWorkflow(given.workflow, row.id);
    }

    const sqlChanged = live !== null && !sameSql(nextSql, port.sqlDefinition);
    const definitionChanged =
      live !== null && (nextOwningGroupId !== port.owningGroupId || sqlChanged);

    let prepared: PreparedPort | null = null;
    if (definitionChanged && nextOwningGroupId) {
      prepared = await this.preparePort(
        nextSql,
        {
          product: row,
          owningGroupId: nextOwningGroupId,
          person,
          buildKind: row.buildKind,
          external: given?.external ?? null,
        },
        port.id,
      );
      if (prepared.waitingFor.length) {
        // Readers keep the current version; the change waits as a draft.
        await this.storeDraft(port, {
          ...(parsePortDraft(port.draft) ?? { spec: EMPTY_VISUAL_QUERY_SPEC }),
          sql: prepared.sqlDefinition,
          sqlEdited: !given?.external,
          inputs: prepared.inputIds,
          ...(given?.external ? { external: given.external } : {}),
        });
        await this.consents.record(row, prepared.inputIds, person, {
          ask: true,
          usage: prepared.usage,
        });
        return this.get(row.id);
      }
      await this.consents.record(row, prepared.inputIds, person, {
        ask: false,
        usage: prepared.usage,
      });
    }
    const actorRef = this.actors.current().ref ?? person.actorRef;
    const nextRevision = definitionChanged ? port.revision + 1 : port.revision;
    if (sqlChanged && prepared && nextOwningGroupId) {
      // Readers get something else: that is a version.
      await this.release(this.currentPrincipal(), row, person, {
        changes: [
          {
            ...portRelease(port, nextOwningGroupId, prepared),
            draft: draftOf(prepared, port.draft),
          },
        ],
      });
      prepared = null;
    }

    await this.prisma.$transaction(async (tx) => {
      if (prepared && live && nextOwningGroupId) {
        await this.applyPortTx(tx, row, live, {
          prepared,
          owningGroupId: nextOwningGroupId,
          actorRef,
        });
      }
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
          ...(body.context !== undefined
            ? { context: parseGuidance(body.context) as Prisma.InputJsonValue }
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
          // Where the table is built is said about it, not part of what
          // readers get: no version for it.
          ...(externalChanged && given?.external
            ? {
                transformationUrl: given.external.transformationUrl,
                linkedAssetId: given.external.linkedAssetId,
              }
            : {}),
          owningGroupId: nextOwningGroupId,
          updatedBy: actorRef,
        },
      });
    });

    const source = await this.systemSource();
    if (prepared && live) {
      await this.writeLineage(live.backingAssetId, source.id, prepared);
      this.catalog.invalidate();
    }

    if (body.sqlGatewayOverride !== undefined) {
      await this.syncSqlGatewayExposure(row.id, row.sqlGatewayOpen);
    }

    await this.recomputeHealth(row.id);
    // The release told about the new SQL already.
    if (sqlChanged) return this.get(row.id);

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
      live ? [live.backingAssetId] : [],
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
    metrics?: 'drop_broken',
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const port = row.outputPorts.find((op) => op.id === portId && isPort(op));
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
    if (isLive(port)) {
      await this.release(this.currentPrincipal(), row, person, {
        changes: [],
        removed: port,
        metrics,
        changeSummary: `Removed Output Port "${port.portName}".`,
      });
    } else {
      await this.prisma.dataProductOutputPort.delete({
        where: { id: port.id },
      });
      await this.recomputeHealth(row.id);
    }
    this.recordAudit(
      'data-products.output-port.delete',
      row.id,
      `products.${row.slug}.${port.portName}`,
      [{ field: 'removedPort', to: port.portName }],
      [],
    );
    return this.get(row.id);
  }

  // ── Drafts, proposals and owner consent ─────────────────────────────────

  /** Save the canvas and SQL of a port. What readers get does not change. */
  async saveDraft(
    productId: string,
    portId: string,
    body: SaveOutputPortDraftDto,
  ): Promise<SavedOutputPortDraftDto> {
    const { row, port, person } = await this.editablePort(productId, portId);
    if (row.lifecycleStatus === 'retired') {
      throw new ConflictException('This Data Product is retired.');
    }
    if (sharesTables(row.buildKind) && !body.external && body.sql?.trim()) {
      throw new BadRequestException(
        'This Data Product shares named columns of one table: save `external` (the table and columns) instead of SQL.',
      );
    }
    if (!sharesTables(row.buildKind) && body.external) {
      throw new BadRequestException(
        'This Data Product runs SQL in Classifyre. To share a table built elsewhere, create an external Data Product.',
      );
    }
    let external: ExternalPortSpecDto | ExternalSpec | undefined =
      body.external;
    if (body.workflow) {
      if (isLive(port)) {
        throw new ConflictException(
          'This Output Port is published: its workflow and output stay. Add another port for another output.',
        );
      }
      const definition = await this.portDefinition(row.buildKind, {
        workflow: body.workflow,
        external: body.external,
      });
      external = definition.external ?? undefined;
      await this.linkWorkflow(
        row.id,
        port.id,
        await this.freeWorkflow(definition.workflow, row.id),
      );
    } else if (external) {
      const workflow = await this.workflowPorts.behind(external.targetAssetId);
      this.workflowPorts.assertSameTable(row.buildKind, port, workflow);
      await this.freeWorkflow(workflow, row.id);
      // What is published says so once this draft is ({@link release}).
      if (
        workflow !== undefined &&
        !isLive(port) &&
        !sameLink(port, workflow)
      ) {
        await this.linkWorkflow(row.id, port.id, workflow);
      }
    }
    const draft = await this.portDraft({ ...body, external });
    const version = await this.storeDraft(port, draft, body.baseVersion);
    if (draft.external) {
      // Where the table is built is said about it, not part of what readers
      // get: it holds at once, without a version.
      await this.prisma.dataProductOutputPort.update({
        where: { id: port.id },
        data: {
          transformationUrl: draft.external.transformationUrl,
          linkedAssetId: draft.external.linkedAssetId,
        },
      });
    }
    if (row.owningGroupId) {
      await this.consents.record(row, draft.inputs, person);
    }
    const tables = await this.catalog.tables();
    return {
      version,
      inputs: await this.previewInputViews(draft.inputs, {
        tables: tables.tables,
        sources: tables.sources,
        groupCatalog: null,
        person,
        consents: await this.consentViews(row, draft.inputs),
      }),
    };
  }

  /**
   * Publish a port's draft. When an owner has not agreed yet they are asked,
   * and the draft stays a draft: readers keep what they have.
   */
  async publishPort(
    principal: Principal,
    productId: string,
    portId: string,
  ): Promise<PublishOutputPortResultDto> {
    const { row, port } = await this.editablePort(productId, portId);
    if (!row.owningGroupId || row.lifecycleStatus === 'proposed') {
      throw new BadRequestException(
        'A team has to claim this proposal before it can be published.',
      );
    }
    if (row.lifecycleStatus === 'retired') {
      throw new ConflictException('This Data Product is retired.');
    }
    const draft = parsePortDraft(port.draft);
    if (!draft?.sql.trim()) {
      throw new BadRequestException(
        port.workflowId
          ? 'Its workflow has not made the table yet: run the workflow first.'
          : 'There is no SQL to publish yet: join tables on the canvas or write the query.',
      );
    }
    if (isLive(port) && sameSql(draft.sql, port.sqlDefinition)) {
      return {
        published: true,
        waitingFor: [],
        product: await this.get(row.id),
      };
    }
    return this.publishVersion(principal, row.id, { portIds: [port.id] });
  }

  /** A publishing team takes a proposal on; the proposer stays named. */
  async claim(
    productId: string,
    body: ClaimDataProductDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    const owningGroupId = this.validateGroupId(body.owningGroupId);
    await this.assertMayPublish();
    if (!person.groupIds.includes(owningGroupId)) {
      throw new ForbiddenException('Pick an owning group you belong to.');
    }
    const actorRef = this.actors.current().ref ?? person.actorRef;
    // Two teams may press the button at once: only one gets it.
    const claimed = await this.prisma.dataProduct.updateMany({
      where: { id: row.id, lifecycleStatus: 'proposed' },
      data: {
        lifecycleStatus: 'draft',
        owningGroupId,
        ownerUserRef: person.actorRef,
        updatedBy: actorRef,
      },
    });
    if (!claimed.count) {
      throw new ConflictException(
        'This Data Product is not a proposal anymore.',
      );
    }
    await this.prisma.dataProductOutputPort.updateMany({
      where: { dataProductId: row.id, owningGroupId: null },
      data: { owningGroupId },
    });
    const inputs = draftInputsOf(row.outputPorts);
    await this.consents.record(
      { ...row, owningGroupId, ownerUserRef: person.actorRef },
      inputs,
      person,
    );
    this.recordAudit(
      'data-products.claim',
      row.id,
      `products.${row.slug}`,
      [
        { field: 'owningGroup', to: owningGroupId },
        { field: 'owner', from: row.ownerUserRef, to: person.actorRef },
      ],
      inputs,
    );
    void this.events?.record({
      type: 'data_product.claimed',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: row.id, name: row.name },
      data: { dataProductId: row.id, slug: row.slug, owningGroupId },
    });
    const names = await this.names([`group:${owningGroupId}`]);
    await this.notifier.dataProductClaimed({
      dataProductId: row.id,
      dataProductName: row.name,
      proposerRef: row.createdBy ?? row.ownerUserRef,
      groupName: names.get(`group:${owningGroupId}`) ?? owningGroupId,
      actorRef,
    });
    return this.get(row.id);
  }

  /** Ask the owners now, without publishing; asks again after a no. */
  async requestConsent(
    productId: string,
    body: RequestInputConsentDto,
  ): Promise<DataProductDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the team of this Data Product can ask for approval.',
      );
    }
    if (!row.owningGroupId) {
      throw new BadRequestException(
        'A team has to claim this proposal before owners are asked.',
      );
    }
    const inputs = [
      ...new Set([
        ...draftInputsOf(row.outputPorts),
        ...row.outputPorts.flatMap((op) => op.inputs),
      ]),
    ];
    const asked = body.assetIds?.length
      ? inputs.filter((id) => body.assetIds!.includes(id))
      : inputs;
    if (!asked.length) {
      throw new BadRequestException('This Data Product reads no such table.');
    }
    await this.consents.record(row, asked, person, {
      ask: true,
      note: body.note,
      usage: await this.portsUsage(row, person),
    });
    return this.get(row.id);
  }

  /**
   * The columns of each table the product's ports read, drafts first, for an
   * owner's question. A port that cannot be described tells nothing.
   */
  private async portsUsage(
    row: ProductRow,
    person: ClsPerson,
  ): Promise<Map<string, string[] | null>> {
    const out = new Map<string, string[] | null>();
    for (const port of row.outputPorts) {
      const sql =
        parsePortDraft(port.draft)?.sql?.trim() || port.sqlDefinition?.trim();
      const owningGroupId = port.owningGroupId ?? row.owningGroupId;
      if (!sql || !owningGroupId) continue;
      const inspected = await this.inspectPort(
        sql,
        { product: row, owningGroupId, person },
        port.id,
      ).catch(() => null);
      for (const [id, columns] of inspected?.prepared.usage ?? []) {
        const had = out.get(id);
        out.set(
          id,
          had === null || columns === null
            ? null
            : [...new Set([...(had ?? []), ...columns])].sort(),
        );
      }
    }
    return out;
  }

  async decideConsent(
    productId: string,
    assetId: string,
    body: DecideInputConsentDto,
  ): Promise<DataProductConsentRequestDto> {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    const actor = this.actors.current();
    if (actor.via === 'agent' || actor.kind === 'agent') {
      await this.assertAgentMayDecide(row, assetId, body);
    }
    await this.consents.decide(
      row,
      assetId,
      person,
      body.decision,
      body.note ?? null,
      body.expiresAt ? new Date(body.expiresAt) : null,
    );
    if (body.decision === 'approve') await this.forgetHeld(row.id);
    await this.reconcileProductAccess(row.id);
    const [view] = await this.consentRequestViews([{ product: row, assetId }]);
    return view;
  }

  /**
   * The last owner agreed: ports a first run could not publish no longer wait
   * for one. Publishing says so should something else be in the way.
   */
  private async forgetHeld(productId: string): Promise<void> {
    const open = await this.prisma.dataProductInputConsent.count({
      where: {
        dataProductId: productId,
        status: { in: ['pending', 'rejected'] },
      },
    });
    if (open) return;
    await this.prisma.dataProductOutputPort.updateMany({
      where: { dataProductId: productId, publishHeld: { not: null } },
      data: { publishHeld: null },
    });
  }

  /**
   * An agent answers for an owner only within rules checked here, whatever
   * its instructions or the product's text say: it approves masked use with
   * a purpose, for a limited time, and never says no. The rest is a person's.
   */
  private async assertAgentMayDecide(
    row: Awaited<ReturnType<DataProductsService['findProductOrThrow']>>,
    assetId: string,
    body: DecideInputConsentDto,
  ): Promise<void> {
    const refuse = (why: string) => {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'AGENT_MAY_NOT_DECIDE',
        message: `An agent may not decide this: ${why} Flag it for a person instead.`,
      });
    };
    if (body.decision !== 'approve') {
      refuse('a no is for the owner to give.');
    }
    const [[view], classified] = await Promise.all([
      this.consentRequestViews([{ product: row, assetId }]),
      this.catalog.classificationsOf([assetId]),
    ]);
    const problem = agentApprovalProblem({
      purpose: view?.usage.purpose ?? '',
      columns: view?.usage.columns ?? null,
      rows: view?.usage.rows ?? null,
      classified: new Map(
        [...(classified.get(assetId) ?? new Map<string, string>())].map(
          ([name, level]) => [name.toLowerCase(), level] as const,
        ),
      ),
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
    });
    if (problem) refuse(problem);
  }

  /** What every Data Product asked (or was told) about a table or source. */
  async consentsOf(
    scopeType: unknown,
    scopeId: unknown,
  ): Promise<DataProductConsentRequestDto[]> {
    const target = await this.inputTarget(scopeType, scopeId);
    const rows = await this.prisma.dataProductInputConsent.findMany({
      where:
        target.scopeType === 'asset'
          ? { assetId: target.id }
          : { asset: { sourceId: target.id } },
      include: { dataProduct: true },
      orderBy: { requestedAt: 'desc' },
      take: 200,
    });
    return this.consentRequestViews(
      rows.map((r) => ({ product: r.dataProduct, assetId: r.assetId })),
    );
  }

  /** What waits for this person: tables they answer for, and proposals. */
  async pendingDecisions(): Promise<DataProductPendingDecisionsDto> {
    const person = this.optionalPerson();
    if (!person) return { consents: [], proposals: [] };
    const [rows, proposals] = await Promise.all([
      this.consents.pendingFor(person),
      person.groupIds.length && (await this.can('data_product.publish'))
        ? this.prisma.dataProduct.findMany({
            where: { lifecycleStatus: 'proposed' },
            include: { glossaryTerms: TERM_LINKS },
            orderBy: { createdAt: 'asc' },
            take: 100,
          })
        : Promise.resolve([]),
    ]);
    const names = await this.names(
      proposals.map((p) => p.createdBy ?? p.ownerUserRef),
    );
    return {
      consents: await this.consentRequestViews(
        rows.map((r) => ({ product: r.dataProduct, assetId: r.assetId })),
      ),
      proposals: proposals.map((p) => {
        const ref = p.createdBy ?? p.ownerUserRef;
        return {
          id: p.id,
          name: p.name,
          domains: splitTerms(p.glossaryTerms).domains,
          description: p.description,
          proposedBy: { ref, name: names.get(ref) ?? ref },
          createdAt: p.createdAt,
        };
      }),
    };
  }

  /** For the builder's list: what each visible table needs before it is used. */
  async inputOptions(productId?: string): Promise<DataProductInputOptionDto[]> {
    const person = this.person();
    const product = productId ? await this.findProductOrThrow(productId) : null;
    const catalog = await this.catalog.catalog();
    const tables = catalog.sources.flatMap((s) => s.tables);
    const ids = tables.map((t) => t.assetId);
    const owningGroupId = product?.owningGroupId ?? null;
    const [states, blocks, groupCatalog] = await Promise.all([
      this.consents.evaluate(
        { id: product?.id ?? null, owningGroupId },
        ids,
        person,
      ),
      product
        ? this.activeBlocksForInputs(this.prisma, product.id, ids)
        : Promise.resolve(new Map<string, unknown>()),
      owningGroupId
        ? this.resolver.catalogForGroup(owningGroupId)
        : Promise.resolve(null),
    ]);
    const views = await this.consentDtos(states, person);
    const groupReads = new Set(
      (groupCatalog?.sources ?? []).flatMap((s) =>
        s.tables.filter((t) => t.canQuery).map((t) => t.assetId),
      ),
    );
    return tables.flatMap((table) => {
      const state = states.get(table.assetId);
      const consent = views.get(table.assetId);
      if (!state || !consent) return [];
      const free = state.status === 'not_required';
      return [
        {
          assetId: table.assetId,
          kind: state.kind,
          consent,
          blocked: blocks.has(table.assetId),
          problem: !free
            ? null
            : !table.canQuery
              ? 'you_cannot_query'
              : owningGroupId && !groupReads.has(table.assetId)
                ? 'group_cannot_query'
                : null,
        },
      ];
    });
  }

  private async editablePort(productId: string, portId: string) {
    const row = await this.findProductOrThrow(productId);
    const port = row.outputPorts.find((op) => op.id === portId && isPort(op));
    if (!port) {
      throw new NotFoundException(
        'No Output Port has this id on this Data Product.',
      );
    }
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, its team, or a workspace manager can edit Output Ports.',
      );
    }
    return { row, port, person };
  }

  private async assertMayPublish(): Promise<void> {
    if (await this.can('data_product.publish')) return;
    throw new ForbiddenException(
      'Building a Data Product for a group requires the Data product publisher role. You can propose it instead.',
    );
  }

  /**
   * A draft as it is stored. Hand-written SQL decides what the port reads;
   * otherwise the tables on the canvas do, joined or not.
   */
  private async portDraft(input: {
    spec?: unknown;
    sql: string;
    sqlEdited: boolean;
    /** An external port: the SQL is written from the table and columns. */
    external?: unknown;
  }): Promise<PortDraft> {
    if (input.external !== undefined && input.external !== null) {
      const external = this.externalSpec(input.external);
      return {
        spec: EMPTY_VISUAL_QUERY_SPEC,
        sql: await this.externalSql(external),
        sqlEdited: false,
        inputs: [
          external.targetAssetId,
          ...(await this.tablesBehind([external.targetAssetId])),
        ],
        external,
      };
    }
    const parsed = VisualQuerySpecSchema.safeParse(input.spec ?? {});
    if (!parsed.success) {
      throw new BadRequestException('The canvas could not be read.');
    }
    const sql = (input.sql ?? '').trim();
    if (sql.length > SQL_MAX) {
      throw new BadRequestException(
        `SQL definition must be at most ${SQL_MAX} characters.`,
      );
    }
    const { tables } = await this.catalog.tables();
    const known = new Set(tables.map((t) => t.assetId));
    const bySql = new Map(
      tables.map((t) => [t.sqlName.toLowerCase(), t.assetId]),
    );
    const named = extractThreePartNames(
      stripLiteralsAndComments(sql).toLowerCase(),
    ).flatMap((name) => bySql.get(name) ?? []);
    const inputs =
      input.sqlEdited && sql
        ? named
        : [...parsed.data.tables.map((t) => t.assetId), ...named];
    const read = [...new Set(inputs)].filter((id) => known.has(id));
    return {
      spec: parsed.data,
      sql,
      sqlEdited: input.sqlEdited,
      inputs: [...read, ...(await this.tablesBehind(read))],
    };
  }

  /** What the workflow results among these tables were made from. */
  private async tablesBehind(assetIds: readonly string[]): Promise<string[]> {
    const { tables, published } = await this.catalog.tables();
    const sourceOf = new Map(tables.map((t) => [t.assetId, t.sourceId]));
    return madeFrom(assetIds, (id) => sourceOf.get(id), published);
  }

  /** Writes a draft over the version it started from, or refuses with 409. */
  /**
   * A port's definition as its product is built: SQL for a live product,
   * a table and named columns for an external one. Never both.
   */
  private async portDefinition(
    buildKind: string,
    body: {
      sqlDefinition?: string | null;
      external?: unknown;
      workflow?: WorkflowPortSpecDto;
    },
  ): Promise<{
    sql: string;
    external: ExternalSpec | null;
    /** The workflow behind it, named or not. It may build another product. */
    workflow?: PortWorkflow | null;
  }> {
    const hasExternal = body.external !== undefined && body.external !== null;
    if (body.workflow && buildKind !== 'workflow') {
      throw new BadRequestException(
        'This Data Product is not built by a workflow. Create one with `buildKind` "workflow".',
      );
    }
    if (sharesTables(buildKind)) {
      if (body.sqlDefinition?.trim()) {
        throw new BadRequestException(
          buildKind === 'workflow'
            ? 'A Data Product built by a workflow shares one of its outputs: send `workflow` instead of SQL.'
            : 'An external Data Product shares named columns of one table built outside Classifyre: send `external` (the table and columns) instead of SQL.',
        );
      }
      if (body.workflow) {
        const workflow = await this.workflowPorts.named(
          body.workflow,
          this.optionalPerson()?.actorRef ?? null,
        );
        const { resultAssetId } = workflow;
        const given = hasExternal ? this.externalSpec(body.external) : null;
        if (given && given.targetAssetId !== resultAssetId) {
          throw new BadRequestException(
            `The table does not come from output "${workflow.output}" of this workflow.`,
          );
        }
        const external =
          given ??
          (resultAssetId ? await this.wholeResult(resultAssetId) : null);
        return {
          sql: external ? await this.externalSql(external) : '',
          external,
          workflow,
        };
      }
      if (!hasExternal) return { sql: '', external: null };
      const external = this.externalSpec(body.external);
      return {
        sql: await this.externalSql(external),
        external,
        workflow: await this.workflowPorts.behind(external.targetAssetId),
      };
    }
    if (hasExternal) {
      throw new BadRequestException(
        'This Data Product runs SQL in Classifyre. To share a table built elsewhere, create an external Data Product.',
      );
    }
    return { sql: body.sqlDefinition?.trim() ?? '', external: null };
  }

  /** A result with every column a Data Product may share. */
  private async wholeResult(assetId: string): Promise<ExternalSpec> {
    const { tables } = await this.catalog.tables();
    const table = tables.find((t) => t.assetId === assetId);
    if (!table) {
      throw new BadRequestException(
        'The result is not in the catalog yet. Try again in a moment.',
      );
    }
    const names = table.columns.map((c) => c.name);
    const traced = await traceLineage({
      targetAssetId: assetId,
      columns: names,
      edgesInto: (ids) => this.flowEdgesInto(ids),
    });
    const restricted = await this.restrictedColumns([
      assetId,
      ...traced.assetIds,
    ]);
    const columns = names.filter((name) =>
      [
        { assetId, column: name },
        ...(traced.upstreamsOf.get(name.toLowerCase()) ?? []),
      ].every((u) => !restricted.get(u.assetId)?.has(u.column.toLowerCase())),
    );
    if (!columns.length) {
      throw new BadRequestException(
        `Every column of ${table.sqlName} is restricted, so a Data Product may not share it.`,
      );
    }
    return {
      targetAssetId: assetId,
      columns,
      transformationUrl: null,
      linkedAssetId: null,
    };
  }

  /**
   * Ports that waited for a workflow's first run get its table and columns,
   * and are published if somebody asked for that, with the rights they have
   * now. Called after a run was published, and every hour for what was
   * missed. Never throws: the run itself is done.
   */
  async fillWaitingPorts(workflowId?: string): Promise<void> {
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: {
        workflowId: workflowId ?? { not: null },
        versionId: null,
        backingAssetId: null,
        dataProduct: { lifecycleStatus: { not: 'retired' } },
      },
      include: { dataProduct: true },
    });
    if (!ports.length) return;
    const made = await this.workflowPorts.withResults(ports);
    for (const { port, workflow, assetId } of made) {
      try {
        await this.fillPort(port, workflow, assetId);
      } catch (error) {
        this.logger.warn(
          `Output port ${port.id} was not filled from its workflow: ${String(error)}`,
        );
      }
    }
  }

  private async fillPort(
    port: Prisma.DataProductOutputPortGetPayload<{
      include: { dataProduct: true };
    }>,
    workflow: { id: string },
    assetId: string,
  ): Promise<void> {
    if (!parsePortDraft(port.draft)?.external) {
      const external = await this.wholeResult(assetId);
      await this.storeDraft(
        port,
        await this.portDraft({ external, sql: '', sqlEdited: false }),
      );
      await this.prisma.dataProductOutputPort.update({
        where: { id: port.id },
        data: { targetAssetId: assetId },
      });
    }
    // Whoever empties `publishAs` is the one that tries, once.
    if (!port.publishAs) return;
    const mine = await this.prisma.dataProductOutputPort.updateMany({
      where: { id: port.id, publishAs: port.publishAs },
      data: { publishAs: null },
    });
    if (!mine.count) return;
    const held = await this.publishFor(port.publishAs, port, workflow.id).catch(
      (error: unknown) =>
        error instanceof HttpException
          ? error.message
          : 'Publishing failed. Publish it from its page.',
    );
    if (!held) return;
    await this.prisma.dataProductOutputPort.update({
      where: { id: port.id },
      data: { publishHeld: held },
    });
    const product = port.dataProduct;
    await this.notifier.dataProductHeld({
      dataProductId: product.id,
      dataProductName: product.name,
      outputPortSqlName: `products.${product.slug}.${port.portName}`,
      publisherRef: port.publishAs,
      reason: held,
    });
  }

  /** Publish as `ref`, as they are now. Returns why not, or null. */
  private async publishFor(
    ref: string,
    port: { id: string; dataProductId: string },
    workflowId: string,
  ): Promise<string | null> {
    const resolved = await this.identity?.principalFor(
      subOf(ref)!,
      this.cls.get<string>(CLS_NAMESPACE_ID),
      { kind: 'workflow', id: workflowId },
    );
    if (!resolved || 'refused' in resolved) {
      return 'Whoever asked for it can no longer sign in to this workspace.';
    }
    return runAsPrincipal(this.cls, this.identity!, resolved, async () => {
      const { waitingFor } = await this.publishPort(
        this.currentPrincipal(),
        port.dataProductId,
        port.id,
      );
      return waitingFor.length
        ? `The owners of ${waitingFor.join(', ')} have to agree first. They were asked.`
        : null;
    });
  }

  /** Checks what an external port is asked to share; reads nothing. */
  private externalSpec(value: unknown): ExternalSpec {
    const input =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : {};
    const targetAssetId =
      typeof input.targetAssetId === 'string' ? input.targetAssetId.trim() : '';
    if (!targetAssetId) {
      throw new BadRequestException('Pick the table this port shares.');
    }
    // Column names are matched as the catalog does, case aside: "id" and
    // "ID" are one column.
    const columns = Array.isArray(input.columns)
      ? [
          ...new Map(
            input.columns
              .filter((c): c is string => typeof c === 'string')
              .map((c) => c.trim())
              .filter(Boolean)
              .map((c) => [c.toLowerCase(), c] as const),
          ).values(),
        ]
      : [];
    if (!columns.length) {
      throw new BadRequestException(
        'Pick the columns readers get: an external port never shares a whole row.',
      );
    }
    const url =
      typeof input.transformationUrl === 'string'
        ? input.transformationUrl.trim()
        : '';
    if (url && !/^https?:\/\/\S+$/i.test(url)) {
      throw new BadRequestException(
        'The link to where the table is built must start with http:// or https://.',
      );
    }
    const linked =
      typeof input.linkedAssetId === 'string' ? input.linkedAssetId.trim() : '';
    return {
      targetAssetId,
      columns,
      transformationUrl: url || null,
      linkedAssetId: linked || null,
    };
  }

  /**
   * The SQL of an external port: the named columns of one scanned table,
   * spelled as the catalog has them. The table may not be another Data
   * Product's port: that is a chain, built in Classifyre.
   */
  private async externalSql(spec: ExternalSpec): Promise<string> {
    const { tables } = await this.catalog.tables();
    const table = tables.find((t) => t.assetId === spec.targetAssetId);
    if (!table) {
      throw new BadRequestException(
        'This table is not in the catalog: scan its source first.',
      );
    }
    if (table.location?.kind === 'dataset') {
      throw new BadRequestException(
        `${table.sqlName} is a Data Product port. An external Data Product shares a table built outside Classifyre; to build on another product, create a live query Data Product.`,
      );
    }
    if (!table.queryable) {
      throw new BadRequestException(
        `${table.sqlName} cannot be read by Classifyre${table.reason ? `: ${table.reason}` : ''}.`,
      );
    }
    if (spec.linkedAssetId) {
      // Only an asset the lineage graph says builds this table: any other id
      // would show its name to everyone who reads the product.
      const builds = await this.prisma.edge.findFirst({
        where: {
          relationClass: 'FLOW',
          toType: 'asset',
          toId: spec.targetAssetId,
          viaId: spec.linkedAssetId,
        },
        select: { id: true },
      });
      if (!builds) {
        throw new BadRequestException(
          `The linked asset does not build ${table.sqlName}: pick one of the jobs or notebooks lineage shows for it, or leave it out.`,
        );
      }
    }
    const byName = new Map(
      table.columns.map((c) => [c.name.toLowerCase(), c.name] as const),
    );
    const unknown = spec.columns.filter((c) => !byName.has(c.toLowerCase()));
    if (unknown.length) {
      throw new BadRequestException(
        `${table.sqlName} has no column ${unknown.map((c) => `"${c}"`).join(', ')}.`,
      );
    }
    return externalPortSql(
      table.sqlName,
      spec.columns.map((c) => byName.get(c.toLowerCase())!),
    );
  }

  /**
   * A scanned table as an external port would share it, before any column is
   * picked: what each column inherits (masks, also through lineage), which
   * ones a Data Product may never share, and where the table comes from.
   */
  async externalTarget(assetId: string): Promise<ExternalTargetDto> {
    const [mine, all] = await Promise.all([
      this.catalog.catalog(),
      this.catalog.tables(),
    ]);
    const table = mine.sources
      .flatMap((source) => source.tables)
      .find((t) => t.assetId === assetId);
    if (!table) {
      throw new NotFoundException(
        'This table is not in the catalog, or you may not see it.',
      );
    }
    if (table.location?.kind === 'dataset') {
      throw new BadRequestException(
        `${table.sqlName} is a Data Product port. An external Data Product shares a table built outside Classifyre.`,
      );
    }
    const traced = await traceLineage({
      targetAssetId: assetId,
      columns: table.columns.map((c) => c.name),
      edgesInto: (ids) => this.flowEdgesInto(ids),
    });
    const columns: DatasetColumn[] = table.columns.map((c) => ({
      name: c.name,
      type: c.type,
      traced: true,
      transform: 'IDENTITY',
      upstreams: [
        { assetId, column: c.name },
        ...(traced.upstreamsOf.get(c.name.toLowerCase()) ?? []),
      ],
    }));
    const lineageIds = traced.assetIds;
    const [floors, restricted, builders] = await Promise.all([
      this.catalog.floorsOf(columns, [assetId, ...lineageIds]),
      this.restrictedColumns([assetId, ...lineageIds]),
      this.prisma.edge.findMany({
        where: {
          relationClass: 'FLOW',
          toType: 'asset',
          toId: assetId,
          viaId: { not: null },
          NOT: { viaType: 'data_product_output' },
        },
        select: { viaId: true },
        distinct: ['viaId'],
        take: 20,
      }),
    ]);
    const sqlOf = new Map(all.tables.map((t) => [t.assetId, t.sqlName]));
    const names = await this.assetNames([
      ...lineageIds,
      ...builders.flatMap((b) => b.viaId ?? []),
    ]);
    const nameOf = (id: string) => sqlOf.get(id) ?? names.get(id) ?? id;
    const indirectRestricted = traced.indirect.filter((u) =>
      restricted.get(u.assetId)?.has(u.column),
    );
    const wholeTable = lineageIds.filter(
      (id) =>
        (restricted.get(id)?.size ?? 0) > 0 &&
        !columns.some((c) => c.upstreams.some((u) => u.assetId === id)),
    );
    return {
      assetId,
      sqlName: table.sqlName,
      lineageCoverage: traced.coverage,
      builtFrom: lineageIds.map((id) => ({ assetId: id, name: nameOf(id) })),
      builders: builders.flatMap((b) =>
        b.viaId && names.has(b.viaId)
          ? [{ assetId: b.viaId, name: names.get(b.viaId)! }]
          : [],
      ),
      warnings: [
        ...(indirectRestricted.length
          ? [
              `The table is built by filtering, joining or grouping on a restricted column of ${[...new Set(indirectRestricted.map((u) => nameOf(u.assetId)))].join(', ')}: a Data Product may not share it.`,
            ]
          : []),
        ...(wholeTable.length
          ? [
              `Lineage links ${wholeTable.map(nameOf).join(', ')} to this table only as a whole, and ${wholeTable.length === 1 ? 'it has' : 'they have'} restricted columns: only this table's own classification and masks protect what it shares.`,
            ]
          : []),
      ],
      columns: columns.map((column) => {
        const hit = column.upstreams.find((u) =>
          restricted.get(u.assetId)?.has(u.column.toLowerCase()),
        );
        return {
          column: this.columnView(column, floors.get(column.name), sqlOf),
          restricted: Boolean(hit),
          restrictedVia:
            hit && hit.assetId !== assetId ? nameOf(hit.assetId) : null,
        };
      }),
    };
  }

  /** Names of assets that may not be tables of the catalog (notebooks…). */
  private async assetNames(
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return new Map();
    const rows = await this.prisma.asset.findMany({
      where: { id: { in: wanted } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private async buildKindOf(productId?: string | null): Promise<string> {
    if (!productId) return 'live_sql';
    const row = await this.prisma.dataProduct.findUnique({
      where: { id: productId },
      select: { buildKind: true },
    });
    return row?.buildKind ?? 'live_sql';
  }

  /** Where an existing external port's table is built: the draft's, else live. */
  private async provenanceOf(
    portId?: string,
  ): Promise<Pick<ExternalSpec, 'transformationUrl' | 'linkedAssetId'> | null> {
    if (!portId) return null;
    const port = await this.prisma.dataProductOutputPort.findUnique({
      where: { id: portId },
      select: { draft: true, transformationUrl: true, linkedAssetId: true },
    });
    if (!port) return null;
    return (
      parsePortDraft(port.draft)?.external ?? {
        transformationUrl: port.transformationUrl,
        linkedAssetId: port.linkedAssetId,
      }
    );
  }

  /**
   * FLOW edges into these assets, from other assets (the lineage graph). All
   * of them, page by page: an edge left out would drop the masks and
   * refusals it carries.
   */
  private async flowEdgesInto(assetIds: string[]): Promise<LineageEdgeRow[]> {
    if (!assetIds.length) return [];
    const PAGE = 2000;
    const rows: {
      id: string;
      fromId: string;
      toId: string;
      granularity: string;
      fieldMappings: Prisma.JsonValue;
    }[] = [];
    for (;;) {
      const page = await this.prisma.edge.findMany({
        where: {
          relationClass: 'FLOW',
          fromType: 'asset',
          toType: 'asset',
          toId: { in: assetIds },
        },
        select: {
          id: true,
          fromId: true,
          toId: true,
          granularity: true,
          fieldMappings: true,
        },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(rows.length
          ? { cursor: { id: rows[rows.length - 1].id }, skip: 1 }
          : {}),
      });
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows.map((row) => ({
      fromId: row.fromId,
      toId: row.toId,
      granularity: row.granularity === 'FIELD' ? 'FIELD' : 'DATASET',
      fieldMappings: row.fieldMappings,
    }));
  }

  private async storeDraft(
    port: { id: string; draftVersion: number },
    draft: PortDraft,
    baseVersion = port.draftVersion,
  ): Promise<number> {
    const saved = await this.prisma.dataProductOutputPort.updateMany({
      where: { id: port.id, draftVersion: baseVersion },
      data: {
        draft: draft as unknown as Prisma.InputJsonValue,
        draftVersion: baseVersion + 1,
        updatedBy: this.actors.current().ref ?? null,
      },
    });
    if (!saved.count) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'DRAFT_CHANGED',
        message:
          'Someone else saved this draft in the meantime. Reload it to see their version.',
      });
    }
    return baseVersion + 1;
  }

  private async consentViews(
    product: ConsentProduct,
    assetIds: readonly string[],
  ): Promise<Map<string, ConsentView>> {
    const person = this.optionalPerson() ?? null;
    return this.viewsOf(
      await this.consents.shown(product, assetIds, person),
      person,
    );
  }

  private async viewsOf(
    states: ReadonlyMap<string, ConsentState>,
    person: ClsPerson | null,
  ): Promise<Map<string, ConsentView>> {
    const dtos = await this.consentDtos(states, person);
    return new Map(
      [...states].map(([id, state]) => [
        id,
        { kind: state.kind, consent: dtos.get(id)! },
      ]),
    );
  }

  private async consentDtos(
    states: ReadonlyMap<string, ConsentState>,
    person: ClsPerson | null,
  ): Promise<Map<string, DataProductInputConsentDto>> {
    const names = await this.names(
      [...states.values()].flatMap((s) => [
        ...deciders(s.subject),
        s.basisRef ?? '',
        s.row?.requestedBy ?? '',
        s.row?.decidedBy ?? '',
        s.pendingChange?.requestedBy ?? '',
      ]),
    );
    const actor = (ref: string | null | undefined) =>
      ref ? { ref, name: names.get(ref) ?? ref } : null;
    const out = new Map<string, DataProductInputConsentDto>();
    for (const [assetId, s] of states) {
      // An answer on record counts only while the state rests on it.
      const row = s.row && s.row.status === s.status ? s.row : null;
      const answered = row !== null && row.status !== 'pending';
      out.set(assetId, {
        status: s.status,
        reason: s.reason,
        basisRole: s.basisRole,
        basis: actor(s.basisRef),
        deciders: deciders(s.subject).map((ref) => actor(ref)!),
        requestedBy: actor(row?.requestedBy),
        requestedAt: row?.requestedAt ?? null,
        decidedBy: answered ? actor(row.decidedBy) : null,
        decidedAt: answered ? row.decidedAt : null,
        note: row?.note ?? null,
        canDecide:
          s.row !== null && (await this.consents.mayDecide(s.subject, person)),
        expiresAt: s.row?.expiresAt ?? null,
        approvedColumns: parseApprovedColumns(s.row?.approvedColumns),
        change:
          s.pendingChange &&
          (s.row?.status === 'pending' || s.row?.status === 'approved')
            ? {
                reason: s.pendingChange.reason,
                columns: s.pendingChange.columns,
                requestedBy: actor(s.pendingChange.requestedBy),
                requestedAt: s.pendingChange.requestedAt,
                note: s.pendingChange.note,
                refused: Boolean(s.pendingChange.refusedAt),
                refusedNote: s.pendingChange.refusedNote ?? null,
              }
            : null,
      });
    }
    return out;
  }

  private async consentRequestViews(
    items: { product: ConsentProduct; assetId: string }[],
  ): Promise<DataProductConsentRequestDto[]> {
    if (!items.length) return [];
    const tables = await this.catalog.tables();
    const nameOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    const names = await this.names(
      items.map(({ product }) =>
        product.owningGroupId ? `group:${product.owningGroupId}` : '',
      ),
    );
    const byProduct = new Map<string, typeof items>();
    for (const item of items) {
      byProduct.set(item.product.id, [
        ...(byProduct.get(item.product.id) ?? []),
        item,
      ]);
    }
    const views = new Map<string, ConsentView>();
    const usages = new Map<string, DataProductConsentUsageDto>();
    for (const [id, group] of byProduct) {
      const found = await this.consentViews(
        group[0].product,
        group.map((i) => i.assetId),
      );
      for (const [assetId, view] of found) views.set(`${id}:${assetId}`, view);
      const usage = await this.consentUsages(
        group[0].product,
        group.map((i) => i.assetId),
        found,
      );
      for (const [assetId, u] of usage) usages.set(`${id}:${assetId}`, u);
    }
    return items.flatMap(({ product, assetId }) => {
      const view = views.get(`${product.id}:${assetId}`);
      const usage = usages.get(`${product.id}:${assetId}`);
      if (!view || !usage) return [];
      return [
        {
          dataProductId: product.id,
          dataProductName: product.name,
          dataProductSlug: product.slug,
          owningGroup: groupOf(product.owningGroupId, names),
          assetId,
          inputName: nameOf.get(assetId) ?? assetId,
          consent: view.consent,
          usage,
        },
      ];
    });
  }

  /**
   * What an owner agrees to, per table of one product: its purpose and owner,
   * the groups that read it, the columns of the table it returns as its
   * readers get them, and the rows its owning group reads.
   */
  private async consentUsages(
    product: ConsentProduct,
    assetIds: readonly string[],
    views: ReadonlyMap<string, ConsentView>,
  ): Promise<Map<string, DataProductConsentUsageDto>> {
    const [full, groupCatalog] = await Promise.all([
      this.prisma.dataProduct.findUnique({
        where: { id: product.id },
        select: {
          description: true,
          grants: { select: { groupId: true, expiresAt: true } },
          outputPorts: {
            where: { versionId: null },
            select: { columns: true, inputs: true },
          },
        },
      }),
      product.owningGroupId
        ? this.resolver.catalogForGroup(product.owningGroupId, assetIds)
        : Promise.resolve(null),
    ]);
    const now = Date.now();
    const grants = (full?.grants ?? []).filter(
      (g) => !g.expiresAt || g.expiresAt.getTime() > now,
    );
    const names = await this.names([
      product.ownerUserRef,
      ...grants.map((g) => `group:${g.groupId}`),
    ]);
    const groupTables = new Map(
      (groupCatalog?.sources ?? []).flatMap((s) =>
        s.tables.map((t) => [t.assetId, t] as const),
      ),
    );
    // The columns the live ports return, when nothing more is asked.
    const live = columnsUsed(
      (full?.outputPorts ?? []).flatMap((op) =>
        parseDatasetColumns(op.columns),
      ),
      [...assetIds],
    );
    const out = new Map<string, DataProductConsentUsageDto>();
    for (const assetId of assetIds) {
      const consent = views.get(assetId)?.consent;
      const columns =
        consent?.change?.columns !== undefined && consent.change
          ? consent.change.columns
          : (consent?.approvedColumns ?? live.get(assetId) ?? null);
      const floors = columns
        ? await this.catalog.floorsOf(
            columns.map((name) => ({
              name,
              type: '',
              traced: true,
              upstreams: [{ assetId, column: name }],
            })),
            [assetId],
          )
        : null;
      out.set(assetId, {
        purpose: full?.description ?? '',
        owner: {
          ref: product.ownerUserRef,
          name: names.get(product.ownerUserRef) ?? product.ownerUserRef,
        },
        readerGroups: grants.map((g) => ({
          id: g.groupId,
          name: names.get(`group:${g.groupId}`) ?? g.groupId,
          expiresAt: g.expiresAt,
        })),
        columns: columns
          ? columns.map((name) => {
              const policy = floors?.get(name)?.policy;
              return {
                name,
                access: policy?.action ?? 'clear',
                mask: policy?.action === 'mask' ? (policy.mask ?? null) : null,
              };
            })
          : null,
        rows: product.owningGroupId
          ? (groupRowsOf(groupTables.get(assetId)) ?? 'none')
          : null,
      });
    }
    return out;
  }

  /**
   * Who would notice a breaking change, a deprecation or a retirement: the
   * products built on this one, the SQL connections that read it, and MCP
   * clients (people and agents) that read it lately.
   */
  async consumers(productId: string): Promise<DataProductConsumersDto> {
    const row = await this.findProductOrThrow(productId);
    // It names people and their connections: for those who answer for it.
    if (!(await this.mayManageProduct(row, this.person()))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, or a workspace manager can see who uses it.',
      );
    }
    const days = CONSUMER_DAYS;
    const since = new Date(Date.now() - days * 86_400_000);
    const [ports, downstream, scopedConnections] = await Promise.all([
      this.prisma.dataProductOutputPort.findMany({
        where: { dataProductId: row.id, backingAssetId: { not: null } },
        select: { id: true, portName: true, backingAssetId: true },
      }),
      this.prisma.dataProductInputPort.findMany({
        where: {
          upstreamOutputPort: { dataProductId: row.id },
          dataProductId: { not: row.id },
        },
        select: {
          upstreamOutputPort: { select: { portName: true } },
          dataProduct: {
            select: {
              id: true,
              slug: true,
              name: true,
              ownerUserRef: true,
              lifecycleStatus: true,
            },
          },
        },
      }),
      this.prisma.dataConnection.findMany({
        where: {
          scopeDataProductIds: { has: row.id },
          revokedAt: null,
        },
        select: {
          id: true,
          name: true,
          personRef: true,
          lastUsedAt: true,
        },
      }),
    ]);
    const assetIds = ports.flatMap((p) => p.backingAssetId ?? []);
    const [byConnection, byMcp, total] = assetIds.length
      ? await Promise.all([
          this.prisma.$queryRaw<{ connection: string; count: bigint }[]>`
            SELECT substring(r FROM 12) AS connection, count(*) AS count
              FROM audit_events, unnest(resources) AS r
             WHERE entity_type = 'asset'
               AND entity_id = ANY(${assetIds}::text[])
               AND operation = 'query-runs.read-table'
               AND occurred_at >= ${since}
               AND r LIKE 'connection:%'
             GROUP BY 1`,
          this.prisma.$queryRaw<
            { actor: string | null; count: bigint; last: Date }[]
          >`
            SELECT actor, count(*) AS count, max(occurred_at) AS last
              FROM audit_events
             WHERE entity_type = 'asset'
               AND entity_id = ANY(${assetIds}::text[])
               AND operation = 'query-runs.read-table'
               AND channel = 'mcp'
               AND occurred_at >= ${since}
             GROUP BY 1
             ORDER BY 2 DESC
             LIMIT 50`,
          this.prisma.$queryRaw<{ count: bigint }[]>`
            SELECT count(*) AS count
              FROM audit_events
             WHERE entity_type = 'asset'
               AND entity_id = ANY(${assetIds}::text[])
               AND operation = 'query-runs.read-table'
               AND occurred_at >= ${since}`,
        ])
      : [[], [], [{ count: BigInt(0) }]];
    const queriesOf = new Map(
      byConnection.map((r) => [r.connection, Number(r.count)] as const),
    );
    // Connections that read it among others, not made for it alone.
    const others = await this.prisma.dataConnection.findMany({
      where: {
        id: {
          in: [...queriesOf.keys()].filter(
            (id) => !scopedConnections.some((c) => c.id === id),
          ),
        },
      },
      select: { id: true, name: true, personRef: true, lastUsedAt: true },
    });
    const names = await this.names([
      ...downstream.map((d) => d.dataProduct.ownerUserRef),
      ...scopedConnections.map((c) => c.personRef),
      ...others.map((c) => c.personRef),
      ...byMcp.flatMap((r) => r.actor ?? []),
    ]);
    const actor = (ref: string) => ({ ref, name: names.get(ref) ?? ref });
    const products = new Map<
      string,
      DataProductConsumersDto['downstream'][number]
    >();
    for (const d of downstream) {
      const found = products.get(d.dataProduct.id) ?? {
        id: d.dataProduct.id,
        slug: d.dataProduct.slug,
        name: d.dataProduct.name,
        owner: actor(d.dataProduct.ownerUserRef),
        lifecycleStatus: d.dataProduct.lifecycleStatus,
        reads: [],
      };
      const port = d.upstreamOutputPort?.portName;
      if (port && !found.reads.includes(port)) found.reads.push(port);
      products.set(d.dataProduct.id, found);
    }
    return {
      days,
      downstream: [...products.values()],
      connections: [
        ...scopedConnections.map((c) => ({ ...c, scoped: true })),
        ...others.map((c) => ({ ...c, scoped: false })),
      ]
        .map((c) => ({
          id: c.id,
          name: c.name,
          person: actor(c.personRef),
          scoped: c.scoped,
          queries: queriesOf.get(c.id) ?? 0,
          lastUsedAt: c.lastUsedAt,
        }))
        .sort((a, b) => b.queries - a.queries),
      agents: byMcp.map((r) => ({
        actor: actor(r.actor ?? 'unknown'),
        reads: Number(r.count),
        lastReadAt: r.last,
      })),
      reads: Number(total[0]?.count ?? 0),
    };
  }

  // ── Versioning & Lifecycle / Certification Gate ─────────────────────────

  /** Data Products with a published metric whose name contains `text`. */
  private async withMetricNamed(text: string): Promise<string[]> {
    const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM data_products p
      WHERE EXISTS (
        SELECT 1
        FROM jsonb_array_elements(COALESCE(p.semantics -> 'metrics', '[]')) m
        WHERE m ->> 'label' ILIKE ${like} OR m ->> 'name' ILIKE ${like}
      )`;
    return rows.map((row) => row.id);
  }

  /** What an editor changed about the metrics and has not published. */
  private unpublishedMetrics(
    row: ProductRow & { versions: VersionRow[] },
  ): DataProductDto['unpublishedMetrics'] {
    const draft = row.semanticsDraft as { semantics?: unknown } | null;
    if (!draft) return [];
    return (
      unpublishedSemantics(
        parseSemantics(row.semantics),
        parseSemantics(draft.semantics),
        row.versions,
        portNamesOf(row),
      )?.changes ?? []
    );
  }

  /** Every version, newest first, with what it holds and who reads it. */
  private async versionViews(
    row: ProductRow & { versions: VersionRow[] },
    sqlOf: ReadonlyMap<string, string>,
  ): Promise<
    (Omit<DataProductVersionDto, 'publishedBy'> & {
      publishedBy: string | null;
    })[]
  > {
    const ports = row.outputPorts.filter(isPort).filter(isLive);
    const copiesOf = (version: VersionRow) =>
      row.outputPorts
        .filter((op) => op.versionId === version.id)
        .filter(isLive);
    const reads =
      (await this.insights?.readsInWindows(
        row.versions.flatMap((version) => [
          ...(version.mainSince
            ? ports.map((op) => ({
                key: version.id,
                assetId: op.backingAssetId,
                since: version.mainSince!,
                until: version.mainUntil,
              }))
            : []),
          ...copiesOf(version).map((op) => ({
            key: version.id,
            assetId: op.backingAssetId,
            since: new Date(0),
            until: null,
          })),
        ]),
        LAST_READ_DAYS,
      )) ?? [];
    const now = new Date();
    return [...row.versions]
      .sort((a, b) => compareVersions(b.version, a.version))
      .map((version, index, all) => {
        const own = reads.filter((read) => read.key === version.id);
        const snapshot = parseVersionPorts(version.portsSnapshot);
        const copies = new Map(
          copiesOf(version).map((op) => [op.portName, op]),
        );
        const state = versionState(version, row.currentVersion);
        return {
          id: version.id,
          version: version.version,
          state,
          changeSummary: version.changeSummary,
          ports: snapshot.map((port) => {
            const copy = copies.get(
              versionPortName(port.portName, version.version),
            );
            return {
              id: port.id,
              portName: port.portName,
              displayName: port.displayName,
              sqlName:
                copy && state !== 'retired'
                  ? `products.${row.slug}.${copy.portName}`
                  : null,
              assetId: copy?.backingAssetId ?? null,
              sql: port.sql,
              columns: port.columns.map(({ name, type }) => ({ name, type })),
              inputs: port.inputs.map((id) => ({
                assetId: id,
                sqlName: sqlOf.get(id) ?? id,
              })),
            };
          }),
          metricChanges: compareSemantics(
            parseSemantics(all[index + 1]?.semanticsSnapshot),
            parseSemantics(version.semanticsSnapshot),
            (id) =>
              snapshot.find((port) => port.id === id)?.displayName ??
              portNamesOf(row)(id),
          ).changes,
          canServe:
            snapshot.length > 0 && snapshot.every((port) => port.sql !== null),
          mainSince: version.mainSince,
          mainUntil: version.mainUntil,
          usage: productUsage(
            [version.id],
            own.map((read) => ({ ...read, assetId: read.key })),
            USAGE_DAYS,
            now,
          ),
          lastReadAt: own.reduce<Date | null>(
            (last, read) => (!last || read.last > last ? read.last : last),
            null,
          ),
          publishedBy: version.publishedBy,
          publishedAt: version.publishedAt,
        };
      });
  }

  async editableProduct(productId: string) {
    const row = await this.findProductOrThrow(productId);
    const person = this.person();
    if (!(await this.mayEditProduct(row, person))) {
      throw new ForbiddenException(
        'Only the Data Product owner, a steward, its team, or a workspace manager can change its versions.',
      );
    }
    return { row, person };
  }

  /** A product whose team may put something in front of readers. */
  private assertReleasable(
    row: ProductRow,
  ): asserts row is ProductRow & { owningGroupId: string } {
    if (!row.owningGroupId || row.lifecycleStatus === 'proposed') {
      throw new BadRequestException(
        'A team has to claim this proposal before it can be published.',
      );
    }
    if (row.lifecycleStatus === 'retired') {
      throw new ConflictException('This Data Product is retired.');
    }
  }

  /** The ports whose draft would make the next version. */
  private async changedPorts(
    row: ProductRow,
  ): Promise<{ port: PortRow; draft: PortDraft }[]> {
    const versions = await this.prisma.dataProductVersion.findMany({
      where: { dataProductId: row.id },
      select: { version: true, portsSnapshot: true },
    });
    return row.outputPorts.filter(isPort).flatMap((port) => {
      const draft = parsePortDraft(port.draft);
      return draft?.sql.trim() && isChanged(port, versions)
        ? [{ port, draft }]
        : [];
    });
  }

  /** What publishing now would give: the number, and what changes per port. */
  async nextVersion(productId: string): Promise<NextVersionDto> {
    const { row, person } = await this.editableProduct(productId);
    const [changed, versions] = await Promise.all([
      this.changedPorts(row),
      this.prisma.dataProductVersion.findMany({
        where: { dataProductId: row.id },
        select: { version: true },
      }),
    ]);
    const ports: NextVersionDto['ports'] = [];
    const columnsAfter = new Map<string, DatasetColumn[]>();
    for (const { port, draft } of changed) {
      const live = isLive(port);
      try {
        const { prepared, problems } = await this.inspectPort(
          draft.sql,
          {
            product: row,
            owningGroupId: port.owningGroupId ?? row.owningGroupId,
            person,
            result: declaredColumnsOf(draft.spec),
          },
          port.id,
        );
        columnsAfter.set(port.id, prepared.columns);
        ports.push({
          id: port.id,
          portName: port.portName,
          isNew: !live,
          changes: live
            ? detectBreakingSchemaChanges(
                parseDatasetColumns(port.columns),
                prepared.columns,
              )
            : null,
          problems,
          waitingFor: prepared.waitingFor.map(
            (id) => prepared.sqlOf.get(id) ?? id,
          ),
        });
      } catch (error) {
        // One broken draft must not hide what the others would change.
        if (!(error instanceof BadRequestException)) throw error;
        ports.push({
          id: port.id,
          portName: port.portName,
          isNew: !live,
          changes: null,
          problems: [error.message],
          waitingFor: [],
        });
      }
    }
    const breaking = ports.some((port) => port.changes?.breaking);
    const bump = breaking ? 'major' : 'minor';
    const live = row.outputPorts.filter(isPort).filter(isLive);
    const broken = brokenBy(
      parseSemantics(row.semantics),
      live.map(semanticPortOf),
      live.map((port) =>
        semanticPortOf({
          ...port,
          columns: columnsAfter.get(port.id) ?? port.columns,
        }),
      ),
    );
    return {
      version: nextVersion(
        versions.map((v) => v.version),
        bump,
      ),
      bump,
      breaking,
      ports,
      brokenMetrics: broken.metrics.map(({ id, name, label }) => ({
        id,
        name,
        label,
      })),
      brokenLinks: broken.links.map(({ id, name }) => ({ id, name })),
    };
  }

  /**
   * Publish the drafts of one or more ports as the next version. While an
   * owner still has to agree they are asked, and nothing changes for readers.
   */
  async publishVersion(
    principal: Principal,
    productId: string,
    body: PublishDataProductVersionDto,
  ): Promise<PublishOutputPortResultDto> {
    const { row, person } = await this.editableProduct(productId);
    this.assertReleasable(row);
    const wanted = body.portIds ? new Set(body.portIds) : null;
    const changed = (await this.changedPorts(row)).filter(
      ({ port }) => !wanted || wanted.has(port.id),
    );
    if (!changed.length) {
      throw new BadRequestException(
        'Nothing changed since the last version. Edit an Output Port first.',
      );
    }
    const changes: PortRelease[] = [];
    for (const { port, draft } of changed) {
      const owningGroupId = port.owningGroupId ?? row.owningGroupId;
      const prepared = await this.preparePort(
        draft.sql,
        {
          product: row,
          owningGroupId,
          person,
          buildKind: row.buildKind,
          external: draft.external ?? null,
          result: declaredColumnsOf(draft.spec),
        },
        port.id,
      );
      changes.push({
        ...portRelease(port, owningGroupId, prepared),
        description: port.description || row.description,
      });
    }
    const waiting = changes.filter(
      ({ prepared }) => prepared.waitingFor.length,
    );
    if (waiting.length) {
      for (const { prepared } of waiting) {
        await this.consents.record(row, prepared.inputIds, person, {
          ask: true,
          usage: prepared.usage,
        });
      }
      return {
        published: false,
        waitingFor: [
          ...new Set(
            waiting.flatMap(({ prepared }) =>
              prepared.waitingFor.map((id) => prepared.sqlOf.get(id) ?? id),
            ),
          ),
        ],
        product: await this.get(row.id),
      };
    }
    await this.release(principal, row, person, {
      changes,
      bump: body.bump,
      changeSummary: body.changeSummary,
      previous: body.previous,
      makeMain: body.makeMain,
      metrics: body.metrics,
    });
    return {
      published: true,
      waitingFor: [],
      product: await this.get(row.id),
    };
  }

  private async findVersion(row: ProductRow, versionId: string) {
    const version = await this.prisma.dataProductVersion.findFirst({
      where: { id: versionId, dataProductId: row.id },
    });
    if (!version) {
      throw new NotFoundException('This Data Product has no such version.');
    }
    return version;
  }

  /**
   * The ports of an earlier version, checked again as if published today:
   * its tables may be gone, or no longer open to this team.
   */
  private async versionReleases(
    row: ProductRow & { owningGroupId: string },
    version: VersionRow,
    person: ClsPerson,
  ): Promise<PortRelease[]> {
    const ports = parseVersionPorts(version.portsSnapshot);
    if (!ports.length || ports.some((port) => port.sql === null)) {
      throw new ConflictException(
        `The SQL of version ${version.version} was not kept, so it cannot be served again.`,
      );
    }
    const out: PortRelease[] = [];
    for (const snapshot of ports) {
      const port =
        row.outputPorts.find((op) => op.id === snapshot.id && isPort(op)) ??
        null;
      const owningGroupId = port?.owningGroupId ?? row.owningGroupId;
      const prepared = await this.preparePort(
        snapshot.sql,
        { product: row, owningGroupId, person, buildKind: row.buildKind },
        port?.id,
      );
      if (prepared.waitingFor.length) {
        await this.consents.record(row, prepared.inputIds, person, {
          ask: true,
          usage: prepared.usage,
        });
        throw new ConflictException(
          `An owner has to agree first: ${prepared.waitingFor.map((id) => prepared.sqlOf.get(id) ?? id).join(', ')}. They have been asked.`,
        );
      }
      out.push({
        port,
        portName: snapshot.portName,
        displayName: port?.displayName ?? snapshot.displayName,
        description: port?.description ?? snapshot.description,
        owningGroupId,
        isRequiredForHealth: port?.isRequiredForHealth ?? true,
        sampleQueries: port ? parseSampleQueries(port.sampleQueries) : [],
        prepared,
      });
    }
    return out;
  }

  /**
   * Make a version the one `products.<slug>.<port>` gives. Ports it did not
   * have stay as they are; ports that are gone since do not come back.
   */
  async makeMainVersion(
    principal: Principal,
    productId: string,
    versionId: string,
    body: MakeMainVersionDto,
  ): Promise<DataProductDto> {
    const { row, person } = await this.editableProduct(productId);
    this.assertReleasable(row);
    const version = await this.findVersion(row, versionId);
    if (version.version === row.currentVersion) return this.get(row.id);
    const versions = await this.prisma.dataProductVersion.findMany({
      where: { dataProductId: row.id },
      select: { version: true, portsSnapshot: true },
    });
    const releases = (await this.versionReleases(row, version, person)).filter(
      ({ port }) => port !== null,
    );
    if (!releases.length) {
      throw new ConflictException(
        `None of the Output Ports of version ${version.version} exist anymore.`,
      );
    }
    await this.release(principal, row, person, {
      changes: releases
        .filter(
          ({ port, prepared }) =>
            !port ||
            !isLive(port) ||
            !sameSql(port.sqlDefinition, prepared.sqlDefinition),
        )
        .map((release) => ({
          ...release,
          // Work in progress is kept; a canvas that only showed what was
          // live shows what is live now.
          ...(release.port && !isChanged(release.port, versions)
            ? { draft: draftOf(release.prepared, release.port.draft) }
            : {}),
        })),
      restore: version,
      previous: body.previous,
      // Asked for by name: this one becomes what readers get.
      makeMain: true,
    });
    return this.get(row.id);
  }

  /** Let a version be read at its own address, next to the main one. */
  async serveVersion(
    principal: Principal,
    productId: string,
    versionId: string,
  ): Promise<DataProductDto> {
    const { row, person } = await this.editableProduct(productId);
    this.assertReleasable(row);
    const version = await this.findVersion(row, versionId);
    if (version.version === row.currentVersion) {
      throw new ConflictException('This is the main version already.');
    }
    if (version.status === 'served') return this.get(row.id);
    const releases = await this.versionReleases(row, version, person);
    for (const { prepared } of releases) {
      await this.consents.record(row, prepared.inputIds, person, {
        ask: false,
        usage: prepared.usage,
      });
    }
    const source = await this.systemSource();
    const actorRef = this.actors.current().ref ?? person.actorRef;
    const tables = await this.prisma.$transaction(async (tx) => {
      const out = await this.keepVersionTx(
        tx,
        { row, person, actorRef, sourceId: source.id },
        version,
        releases,
      );
      await tx.dataProductVersion.update({
        where: { id: version.id },
        data: { status: 'served' },
      });
      return out;
    });
    await this.afterRelease(principal, row, source.id, tables);
    this.recordVersionState(row, version.version, 'retired', 'available');
    return this.get(row.id);
  }

  /** Close a version's own address. The main version cannot be retired. */
  async retireVersion(
    productId: string,
    versionId: string,
  ): Promise<DataProductDto> {
    const { row } = await this.editableProduct(productId);
    const version = await this.findVersion(row, versionId);
    if (version.version === row.currentVersion) {
      throw new ConflictException(
        'This is the main version: make another one main first, or retire the Data Product.',
      );
    }
    if (version.status !== 'retired') {
      await this.prisma.$transaction(async (tx) => {
        await this.retireVersionTx(tx, row, version);
        await tx.dataProductVersion.update({
          where: { id: version.id },
          data: { status: 'retired' },
        });
      });
      this.catalog.invalidate();
      this.recordVersionState(row, version.version, 'available', 'retired');
    }
    return this.get(row.id);
  }

  private recordVersionState(
    row: ProductRow,
    version: string,
    from: string,
    to: string,
  ): void {
    this.recordAudit(
      to === 'retired'
        ? 'data-products.version.retire'
        : 'data-products.version.serve',
      row.id,
      `products.${row.slug}`,
      [{ field: `version ${version}`, from, to }],
      [],
    );
  }

  /**
   * The hourly look at end dates (design 2026-12-19): retire what passed its
   * end date, remind readers a week before, and remind a product's team a
   * week before an owner's approval of one of its tables ends. Runs without
   * a person: the retirement is recorded as the system's.
   */
  async sunsetTick(now: Date = new Date()): Promise<{
    retired: number;
    reminded: number;
    consentsReminded: number;
  }> {
    const deprecated = await this.prisma.dataProduct.findMany({
      where: { lifecycleStatus: 'deprecated', sunsetAt: { not: null } },
      select: {
        id: true,
        slug: true,
        name: true,
        badge: true,
        lifecycleStatus: true,
        sunsetAt: true,
        sunsetRemindedAt: true,
        replacementProductId: true,
        deprecationNote: true,
        outputPorts: {
          where: { backingAssetId: { not: null } },
          select: { backingAssetId: true },
        },
      },
    });
    let retired = 0;
    let reminded = 0;
    for (const row of deprecated) {
      const sunsetAt = row.sunsetAt!;
      if (sunsetDue(row, now)) {
        await this.prisma.$transaction(async (tx) => {
          await tx.dataProduct.update({
            where: { id: row.id },
            data: {
              lifecycleStatus: 'retired',
              badge: 'none',
              promotedAt: null,
              promotedBy: null,
              certifiedAt: null,
              certifiedBy: null,
              certificationState: null,
              certificationReason: null,
              updatedBy: SUNSET_ACTOR,
            },
          });
          await tx.assetGovernance.updateMany({
            where: {
              assetId: {
                in: row.outputPorts.flatMap((op) => op.backingAssetId ?? []),
              },
            },
            data: { status: 'RETIRED', updatedBy: SUNSET_ACTOR },
          });
        });
        await this.recomputeHealth(row.id);
        this.catalog.invalidate();
        this.recordAudit(
          'data-products.retire',
          row.id,
          `products.${row.slug}`,
          [
            { field: 'lifecycleStatus', from: 'deprecated', to: 'retired' },
            { field: 'reason', from: null, to: 'end date reached' },
          ],
          [],
        );
        await this.announceSunset(row, 'retired', null, null);
        void this.events?.record({
          type: 'data_product.retired',
          actor: this.actors.current(),
          channel: 'rest',
          subject: { id: row.id, name: row.name },
          data: { dataProductId: row.id, slug: row.slug },
        });
        retired += 1;
        continue;
      }
      if (endsSoon(sunsetAt, row.sunsetRemindedAt, now)) {
        await this.prisma.dataProduct.update({
          where: { id: row.id },
          data: { sunsetRemindedAt: now },
        });
        await this.announceSunset(
          row,
          'soon',
          {
            sunsetAt,
            replacementProductId: row.replacementProductId,
            deprecationNote: row.deprecationNote,
          },
          null,
        );
        reminded += 1;
      }
    }

    const ending = await this.prisma.dataProductInputConsent.findMany({
      where: {
        status: 'approved',
        expiresAt: {
          gt: now,
          lte: new Date(now.getTime() + REMIND_DAYS * 86_400_000),
        },
      },
      select: {
        id: true,
        assetId: true,
        expiresAt: true,
        remindedAt: true,
        dataProduct: {
          select: {
            id: true,
            name: true,
            lifecycleStatus: true,
          },
        },
      },
    });
    let consentsReminded = 0;
    const assets = ending.length
      ? await this.prisma.asset.findMany({
          where: { id: { in: [...new Set(ending.map((c) => c.assetId))] } },
          select: { id: true, name: true },
        })
      : [];
    const nameOf = new Map(assets.map((a) => [a.id, a.name] as const));
    for (const consent of ending) {
      const product = consent.dataProduct;
      if (product.lifecycleStatus === 'retired') continue;
      if (!endsSoon(consent.expiresAt, consent.remindedAt, now)) continue;
      await this.prisma.dataProductInputConsent.update({
        where: { id: consent.id },
        data: { remindedAt: now },
      });
      await this.notifier.dataProductConsentEnding({
        dataProductId: product.id,
        dataProductName: product.name,
        inputName: nameOf.get(consent.assetId) ?? 'one of its tables',
        expiresAt: consent.expiresAt!,
      });
      consentsReminded += 1;
    }
    return { retired, reminded, consentsReminded };
  }

  /** The end date, replacement and note a deprecation is about to have. */
  private async sunsetOf(
    row: {
      id: string;
      sunsetAt: Date | null;
      replacementProductId: string | null;
      deprecationNote: string | null;
    },
    body: TransitionDataProductLifecycleDto,
  ): Promise<{
    sunsetAt: Date;
    replacementProductId: string | null;
    deprecationNote: string | null;
  }> {
    const sunsetAt = body.sunsetAt ? new Date(body.sunsetAt) : row.sunsetAt;
    const problem = sunsetProblem(sunsetAt, new Date());
    if (problem || !sunsetAt) {
      throw new BadRequestException(problem);
    }
    const replacementProductId =
      body.replacementProductId === undefined
        ? row.replacementProductId
        : body.replacementProductId || null;
    if (replacementProductId) {
      if (replacementProductId === row.id) {
        throw new BadRequestException(
          'A Data Product cannot replace itself. Pick another one, or none.',
        );
      }
      const replacement = await this.prisma.dataProduct.findUnique({
        where: { id: replacementProductId },
        select: { lifecycleStatus: true },
      });
      if (
        !replacement ||
        replacement.lifecycleStatus === 'retired' ||
        replacement.lifecycleStatus === 'deprecated'
      ) {
        throw new BadRequestException(
          'The replacement has to be a Data Product that is not deprecated or retired.',
        );
      }
    }
    const deprecationNote =
      body.deprecationNote === undefined
        ? row.deprecationNote
        : body.deprecationNote?.trim().slice(0, 2000) || null;
    return { sunsetAt, replacementProductId, deprecationNote };
  }

  private async announceSunset(
    row: { id: string; name: string },
    kind: 'deprecated' | 'soon' | 'retired',
    sunset: {
      sunsetAt: Date;
      replacementProductId: string | null;
      deprecationNote: string | null;
    } | null,
    actorRef: string | null,
  ): Promise<void> {
    const replacement = sunset?.replacementProductId
      ? await this.prisma.dataProduct.findUnique({
          where: { id: sunset.replacementProductId },
          select: { slug: true, name: true },
        })
      : null;
    await this.notifier.dataProductSunset({
      kind,
      dataProductId: row.id,
      dataProductName: row.name,
      sunsetAt: sunset?.sunsetAt ?? null,
      replacementName: replacement
        ? `${replacement.name} (products.${replacement.slug})`
        : null,
      note: sunset?.deprecationNote ?? null,
      actorRef,
    });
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
    if (
      row.lifecycleStatus === 'proposed' &&
      nextLifecycle !== 'proposed' &&
      nextLifecycle !== 'retired'
    ) {
      throw new BadRequestException('A team has to claim this proposal first.');
    }
    const livePorts = row.outputPorts.filter(isLive);
    if (
      nextLifecycle === 'active' &&
      row.lifecycleStatus !== 'active' &&
      !livePorts.length
    ) {
      throw new BadRequestException(
        'Publish at least one Output Port first: that makes the Data Product active.',
      );
    }
    const nextBadge = (
      nextLifecycle === 'retired' && body.badge === undefined
        ? 'none'
        : (body.badge ?? row.badge)
    ) as DataProductBadge;

    // Deprecation says when it ends and what to use instead (design 2026-12-19).
    const sunset =
      nextLifecycle === 'deprecated' ? await this.sunsetOf(row, body) : null;
    const sunsetChanged =
      sunset !== null &&
      (row.lifecycleStatus !== 'deprecated' ||
        row.sunsetAt?.getTime() !== sunset.sunsetAt.getTime() ||
        row.replacementProductId !== sunset.replacementProductId ||
        row.deprecationNote !== sunset.deprecationNote);
    // A certifier certifies again what needs it (a major version, an input
    // nobody governs): that goes through the gate like a first time.
    const certifying =
      nextBadge === 'certified' &&
      (row.badge !== 'certified' ||
        (body.badge === 'certified' && row.certificationState === 'recertify'));

    if (certifying) {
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
      nextBadge !== row.badge ||
      sunsetChanged
    ) {
      if (!(await this.mayManageProduct(row, person))) {
        throw new ForbiddenException(
          'Only the Data Product owner, a steward, or a workspace manager can change lifecycle or badge.',
        );
      }
    }

    if (nextBadge === 'promoted' && livePorts.length === 0) {
      throw new BadRequestException(
        'Publish at least one Output Port before promoting a Data Product.',
      );
    }

    const effectiveLifecycle: DataProductLifecycleStatus =
      nextBadge === 'certified' && nextLifecycle === 'draft'
        ? 'active'
        : nextLifecycle;

    const govStatus = (
      effectiveLifecycle === 'proposed'
        ? 'DRAFT'
        : effectiveLifecycle.toUpperCase()
    ) as 'DRAFT' | 'ACTIVE' | 'DEPRECATED' | 'RETIRED';

    await this.prisma.$transaction(async (tx) => {
      if (
        row.lifecycleStatus === 'retired' &&
        effectiveLifecycle !== 'retired'
      ) {
        // A retired product let go of its workflows: another may have them.
        await this.workflowPorts.claim(
          tx,
          row.id,
          row.outputPorts.flatMap(({ workflowId }) =>
            workflowId ? [{ workflowId }] : [],
          ),
        );
      }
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
          ...(certifying
            ? {
                certifiedAt: new Date(),
                certifiedBy: actorRef,
                certificationState: 'active',
                certificationReason: null,
              }
            : nextBadge !== 'certified'
              ? { certificationState: null, certificationReason: null }
              : {}),
          ...(sunset
            ? {
                ...sunset,
                ...(row.sunsetAt?.getTime() !== sunset.sunsetAt.getTime()
                  ? { sunsetRemindedAt: null }
                  : {}),
              }
            : effectiveLifecycle === 'active' || effectiveLifecycle === 'draft'
              ? {
                  sunsetAt: null,
                  replacementProductId: null,
                  deprecationNote: null,
                  sunsetRemindedAt: null,
                }
              : {}),
        },
      });
      for (const op of livePorts) {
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
    this.catalog.invalidate();

    this.recordAudit(
      certifying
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
        ...(sunsetChanged && sunset
          ? [
              {
                field: 'sunsetAt',
                from: row.sunsetAt?.toISOString() ?? null,
                to: sunset.sunsetAt.toISOString(),
              },
              {
                field: 'replacementProductId',
                from: row.replacementProductId,
                to: sunset.replacementProductId,
              },
            ]
          : []),
      ],
      [],
    );

    if (sunsetChanged && sunset) {
      await this.announceSunset(row, 'deprecated', sunset, actorRef);
      void this.events?.record({
        type: 'data_product.deprecated',
        actor: this.actors.current(),
        channel: 'rest',
        subject: { id: row.id, name: row.name },
        data: {
          dataProductId: row.id,
          slug: row.slug,
          sunsetAt: sunset.sunsetAt.toISOString(),
          replacementProductId: sunset.replacementProductId,
        },
      });
    }
    if (effectiveLifecycle === 'retired' && row.lifecycleStatus !== 'retired') {
      await this.announceSunset(row, 'retired', null, actorRef);
    }

    if (certifying) {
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
      row.outputPorts
        .filter(isLive)
        .map((op) => resourceScopeId(wsId, op.backingAssetId)),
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
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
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
      requestId: req.id,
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

    if (body?.decision !== 'approve' && body?.decision !== 'deny') {
      throw new BadRequestException(
        'Decision must be either "approve" or "deny".',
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
      requestId: req.id,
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
        outputPort: {
          backingAssetId: { not: null },
          NOT: { version: { is: { status: 'retired' } } },
        },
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
      if (!ip.outputPort?.backingAssetId) continue;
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
        owningGroup: groupOf(groupId, names),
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

    await this.recomputeHealth(row.id, { teamTold: true });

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

    await this.recomputeHealth(row.id, { teamTold: true });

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
      blocked: false,
      reason: null,
      actorRef: this.actors.current().ref ?? null,
    });

    return this.usesOf(target.scopeType, target.id);
  }

  // ── Bitol ODPS ↔ ODCS Export & Import ───────────────────────────────────

  async exportOdps(
    productId: string,
    versionOverride?: string,
  ): Promise<OdpsExportDto> {
    const product = await this.get(productId);
    const livePorts = product.outputPorts.filter(isLive);
    // A proposal has no live port yet: its draft inputs are what it is about.
    const inputs = new Map(
      product.outputPorts
        .flatMap((op) => (isLive(op) ? op.inputs : (op.draft?.inputs ?? [])))
        .map((ip) => [ip.assetId, ip]),
    );
    const refs = await this.governance.contractRefs([
      ...inputs.keys(),
      ...livePorts.map((op) => op.backingAssetId),
    ]);

    const manifest = buildOdpsManifest({
      id: product.id,
      slug: product.slug,
      name: product.name,
      domains: product.domains.map((d) => d.term),
      lifecycleStatus: product.lifecycleStatus,
      badge: product.badge,
      healthStatus: product.healthStatus,
      sunset: product.sunset,
      certification: product.certification,
      version: versionOverride ?? product.currentVersion,
      description: product.description,
      intendedAudience: product.intendedAudience,
      supportChannel: product.slaMetadata.supportChannel ?? null,
      guidance: product.context,
      tags: product.tags,
      buildKind: product.buildKind,
      owner: product.owner,
      stewards: product.stewards,
      url: this.productUrl(product.id),
      inputPorts: [...inputs.values()].map((ip) => ({
        id: ip.id ?? ip.assetId,
        name: ip.sqlName,
        contractId: refs.get(ip.assetId)?.id ?? null,
      })),
      outputPorts: livePorts.map((op) => ({
        id: op.id,
        portName: op.portName,
        displayName: op.displayName,
        description: op.description,
        revision: op.revision,
        contractId: refs.get(op.backingAssetId)?.id ?? op.backingAssetId,
        inputContracts: op.inputs.flatMap((ip) => refs.get(ip.assetId) ?? []),
        guidance: op.context,
        sampleQueries: op.sampleQueries,
        sqlDefinition: op.sqlDefinition ?? '',
        external: op.external
          ? {
              targetTable: op.external.targetTable,
              columns: op.external.columns,
              transformationUrl: op.external.transformationUrl,
            }
          : null,
      })),
    });

    return {
      yaml: serializeOdpsYaml(manifest),
      manifest: manifest as unknown as Record<string, unknown>,
    };
  }

  /** The product and the contract of every published port, as one ZIP. */
  async exportBundle(
    productId: string,
  ): Promise<{ fileName: string; content: Buffer }> {
    const product = await this.get(productId);
    const { yaml } = await this.exportOdps(productId);
    const files = [{ name: 'product.odps.yaml', content: yaml }];
    const host = process.env.SQL_GATEWAY_PUBLIC_HOST?.trim();
    for (const port of product.outputPorts.filter(isLive)) {
      const { contract } = await this.governance.exportContract(
        port.backingAssetId,
        host
          ? {
              host,
              port: Number(process.env.SQL_GATEWAY_PUBLIC_PORT) || 5432,
              database: this.workspaceSlug() ?? '',
              schema: `products.${product.slug}`,
            }
          : undefined,
      );
      files.push({
        name: `contracts/${port.portName}.odcs.yaml`,
        content: portableYaml(contract, 0),
      });
    }
    return { fileName: `${product.slug}.zip`, content: zipFiles(files) };
  }

  private workspaceSlug(): string | null {
    return this.cls.isActive()
      ? (this.cls.get<string | undefined>(CLS_SLUG) ?? null)
      : null;
  }

  private productUrl(productId: string): string | null {
    const base = publicAppUrl();
    const slug = this.workspaceSlug();
    return base && slug ? `${base}/${slug}/data-products/${productId}` : null;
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
    const dryRun = body.dryRun !== false;
    const problems = parsed.problems.map((p) => `Not valid ODPS: ${p}`);
    const warnings = [...parsed.warnings];

    const existing = await this.prisma.dataProduct.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing) {
      problems.push(`Data Product slug "products.${slug}" already exists.`);
    }

    // An external port names its table by SQL name: found in this
    // workspace's catalog, it is read with the same columns; not found, the
    // port arrives as an empty draft to pick the table for.
    const { tables } = await this.catalog.tables();
    const externalOf = (op: (typeof parsed.outputPorts)[number]) => {
      if (parsed.buildKind !== 'external' || !op.external) return null;
      const table = tables.find(
        (t) => t.sqlName === op.external!.targetTable.toLowerCase(),
      );
      return table
        ? {
            targetAssetId: table.assetId,
            columns: op.external.columns,
            transformationUrl: op.external.transformationUrl ?? undefined,
          }
        : null;
    };
    for (const op of parsed.outputPorts) {
      const external = externalOf(op);
      if (parsed.buildKind === 'external' && !external) {
        warnings.push(
          op.external
            ? `Output Port "${op.portName}" reads ${op.external.targetTable}, which is not in this workspace's catalog: it is added as a draft without a table.`
            : `Output Port "${op.portName}" names no table: it is added as a draft without one.`,
        );
        continue;
      }
      if (!external && !op.sqlDefinition) {
        warnings.push(
          `Output Port "${op.portName}" has no SQL: it is added as a draft.`,
        );
        continue;
      }
      try {
        const preview = await this.previewPort(
          external
            ? { external, owningGroupId }
            : { sqlDefinition: op.sqlDefinition, owningGroupId },
        );
        problems.push(
          ...preview.problems.map((p) => `Port "${op.portName}": ${p}`),
        );
        if (preview.needsConsent) {
          warnings.push(
            `Output Port "${op.portName}" is added as a draft: the owners of its inputs are asked first.`,
          );
        }
      } catch (err) {
        problems.push(
          `Port "${op.portName}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (dryRun || problems.length > 0) {
      return {
        dryRun,
        valid: problems.length === 0,
        name: parsed.name,
        slug,
        domains: parsed.domains,
        warnings,
        problems,
        portCount: parsed.outputPorts.length,
        product: null,
      };
    }

    const created = await this.create(principal, {
      name: parsed.name,
      slug,
      domainIds: await this.domainIdsFor(parsed.domains),
      description: parsed.description,
      intendedAudience: parsed.intendedAudience,
      owningGroupId,
      tags: parsed.tags,
      context: parsed.guidance,
      buildKind: parsed.buildKind,
      slaMetadata: parsed.supportChannel
        ? { supportChannel: parsed.supportChannel }
        : undefined,
    });
    for (const parsedPort of parsed.outputPorts) {
      const { guidance, external: _named, sqlDefinition, ...port } = parsedPort;
      const external = externalOf(parsedPort);
      await this.addOutputPort(principal, created.id, {
        ...port,
        ...(parsed.buildKind === 'external'
          ? external
            ? { external }
            : {}
          : { sqlDefinition }),
        owningGroupId,
        context: guidance,
      });
    }
    const product = await this.get(created.id);
    return {
      dryRun: false,
      valid: true,
      name: product.name,
      slug: product.slug,
      domains: product.domains.map((d) => d.term),
      warnings,
      problems: [],
      portCount: product.outputPorts.length,
      product,
    };
  }

  // ── Health Rollup Computation ───────────────────────────────────────────

  /** The products named as replacements, read in one go. */
  private async replacementsOf(
    rows: readonly { replacementProductId: string | null }[],
  ): Promise<Map<string, { id: string; slug: string; name: string }>> {
    const ids = [...new Set(rows.flatMap((r) => r.replacementProductId ?? []))];
    if (!ids.length) return new Map();
    const found = await this.prisma.dataProduct.findMany({
      where: { id: { in: ids } },
      select: { id: true, slug: true, name: true },
    });
    return new Map(found.map((p) => [p.id, p]));
  }

  /**
   * {@link recomputeHealth}, then for every product built on it whose
   * health follows, down the whole chain. `seen` keeps a product from being
   * worked out twice in one walk.
   */
  async recomputeHealth(
    productId: string,
    options: {
      seen?: Set<string>;
      /** Its team hears the exact cause on its own, not the health too. */
      teamTold?: boolean;
    } = {},
  ): Promise<void> {
    const { seen = new Set<string>(), teamTold = false } = options;
    if (seen.has(productId)) return;
    seen.add(productId);
    const changed = await this.recomputeOwnHealth(productId, teamTold);
    if (!changed?.length) return;
    const below = await this.prisma.dataProductOutputPort.findMany({
      where: {
        inputs: { hasSome: changed },
        dataProductId: { not: productId },
      },
      select: { dataProductId: true },
    });
    for (const id of new Set((below ?? []).map((p) => p.dataProductId))) {
      await this.recomputeHealth(id, { seen });
    }
  }

  /**
   * Works out one product's health; returns its ports' backing assets when
   * its health or the causes changed (what products built on it read), else
   * null.
   */
  private async recomputeOwnHealth(
    productId: string,
    teamTold: boolean,
  ): Promise<string[] | null> {
    const product = await this.prisma.dataProduct.findUnique({
      where: { id: productId },
      include: {
        blocks: { where: { liftedAt: null } },
        inputConsents: {
          select: {
            assetId: true,
            status: true,
            decidedAt: true,
            expiresAt: true,
            approvedOwningGroupId: true,
          },
        },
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
    if (!product) return null;

    const activeBlocks = product.blocks ?? [];
    const blockedAssetIds = new Set(
      activeBlocks.filter((b) => b.scopeType === 'asset').map((b) => b.scopeId),
    );
    const blockedSourceIds = new Set(
      activeBlocks
        .filter((b) => b.scopeType === 'source')
        .map((b) => b.scopeId),
    );

    // Drafts have no readers: they neither help nor hurt the product's health.
    const livePorts = product.outputPorts.filter(isLive);
    const refusedInputs = new Set(
      (product.inputConsents ?? [])
        .filter((answer) => consentRefused(answer))
        .map((c) => c.assetId),
    );
    const backingIds = livePorts.map((op) => op.backingAssetId);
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
      livePorts.flatMap((op) => op.inputs).length
        ? this.prisma.asset.findMany({
            where: {
              id: {
                in: [...new Set(livePorts.flatMap((op) => op.inputs))],
              },
              status: { not: 'DELETED' },
            },
            select: { id: true },
          })
        : Promise.resolve([]),
    ]);

    const failingSet = new Set(failingQualityAssets.map((f) => f.assetId));
    const existingSet = new Set(existingInputAssets.map((a) => a.id));
    // An external port's table is also only as good as what it is built
    // from: failing tables upstream in the lineage graph count as well.
    const upstreamIssues = await this.upstreamQualityIssues([
      ...livePorts.flatMap((op) => op.inputs),
      ...livePorts.flatMap((op) => op.lineageInputs),
    ]);
    // The port's own table counts here only for what could not be measured:
    // what fails on it is `hasFailingQuality`.
    const unmeasured = await this.unmeasuredCauses([
      ...backingIds,
      ...livePorts.flatMap((op) => [...op.inputs, ...op.lineageInputs]),
    ]);

    const healthOf = (ports: typeof livePorts) =>
      computeProductHealth({
        lifecycleStatus: product.lifecycleStatus,
        ports: ports.map((op) => ({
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
            op.inputPorts.some((ip) => !ip.owningGroupHasAccess) ||
            op.inputs.some((id) => refusedInputs.has(id)),
          hasFailingQuality: failingSet.has(op.backingAssetId),
          hasMissingSource:
            op.inputs.length > 0 &&
            op.inputs.some((id) => !existingSet.has(id)),
          upstreamIssues: [
            ...[...new Set([...op.inputs, ...op.lineageInputs])].flatMap(
              (id) => upstreamIssues.get(id) ?? [],
            ),
            ...[
              ...new Set([
                op.backingAssetId,
                ...op.inputs,
                ...op.lineageInputs,
              ]),
            ].flatMap((id) => (id && unmeasured.get(id)) || []),
          ],
        })),
      });
    const computed = healthOf(livePorts.filter(isPort));
    // An older version that broke is told on its own, not as the product's.
    const ofVersions = healthOf(
      livePorts.filter((op) => !isPort(op)),
    ).portStatuses;

    const previousHealth = product.healthStatus;
    // Certification follows what was measured (DQ-0): see `measuredStatus`.
    const firstCause = computed.healthSummary.causes.find(
      (cause) => cause.kind === 'upstream_quality',
    );
    const certification = nextCertification({
      badge: product.badge,
      state: product.certificationState,
      reason: product.certificationReason,
      healthStatus: computed.healthSummary.measuredStatus,
      healthCause: firstCause
        ? `${firstCause.table} fails "${firstCause.rule}"`
        : null,
    });
    let certified = false;
    await this.prisma.$transaction(async (tx) => {
      await tx.dataProduct.update({
        where: { id: product.id },
        data: {
          healthStatus: computed.healthStatus,
          healthSummary:
            computed.healthSummary as unknown as Prisma.InputJsonValue,
        },
      });
      if (certification) {
        // Only from the state it was worked out from: a "certify again" that
        // landed meanwhile is never undone by health (recertify > suspended
        // > active).
        const moved = await tx.dataProduct.updateMany({
          where: {
            id: product.id,
            badge: 'certified',
            certificationState: product.certificationState,
          },
          data: {
            certificationState: certification.state,
            certificationReason: certification.reason,
          },
        });
        certified = moved.count > 0;
      }
      for (const [portId, runtimeStatus] of [
        ...computed.portStatuses,
        ...ofVersions,
      ]) {
        await tx.dataProductOutputPort.update({
          where: { id: portId },
          data: { runtimeStatus },
        });
      }
    });

    const moved = previousHealth !== computed.healthStatus;
    const next = certification && certified ? certification : null;
    // Health and what it did to the certification are one message.
    const withHealth =
      moved && (next?.state === 'suspended' || next?.state === 'active')
        ? next.state
        : null;
    if (next) await this.announceCertification(product, next, !withHealth);
    if (moved) {
      // One that ended is told as that, not as broken.
      if (
        computed.healthStatus !== 'retired' &&
        ['active', 'deprecated'].includes(product.lifecycleStatus)
      ) {
        await this.notifier.dataProductHealth({
          dataProductId: product.id,
          dataProductName: product.name,
          status: computed.healthStatus,
          problems: computed.healthSummary.causes,
          certification: withHealth,
          teamTold,
        });
      }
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
    const before = parseHealthSummary(product.healthSummary, 0, previousHealth);
    return previousHealth !== computed.healthStatus ||
      before.measuredStatus !== computed.healthSummary.measuredStatus ||
      JSON.stringify(before.causes) !==
        JSON.stringify(computed.healthSummary.causes)
      ? product.outputPorts
          .map((op) => op.backingAssetId)
          .filter((id): id is string => Boolean(id))
      : null;
  }

  /** The rules of these tables whose latest run could not measure them. */
  private async unmeasuredCauses(
    assetIds: readonly string[],
  ): Promise<Map<string, HealthCause[]>> {
    const rules =
      (await this.quality?.unmeasuredRules([...new Set(assetIds)])) ??
      new Map<string, string[]>();
    if (!rules.size) return new Map();
    const { tables } = await this.catalog.tables();
    const sqlOf = new Map(tables.map((t) => [t.assetId, t.sqlName]));
    return new Map(
      [...rules].map(([assetId, names]) => [
        assetId,
        names.map((rule) => ({
          kind: 'not_measured' as const,
          table: sqlOf.get(assetId) ?? assetId,
          rule,
          detail: null,
        })),
      ]),
    );
  }

  /**
   * The failing quality rules (freshness included) of these input tables, as
   * a reader is told them: table, rule, what it measured.
   */
  private async upstreamQualityIssues(
    inputIds: readonly string[],
  ): Promise<Map<string, HealthCause[]>> {
    const out = new Map<string, HealthCause[]>();
    const ids = [...new Set(inputIds)];
    if (!ids.length) return out;
    const [failing, upstreamPorts] = await Promise.all([
      this.prisma.finding.findMany({
        where: {
          assetId: { in: ids },
          detectorType: DetectorType.QUALITY,
          status: FindingStatus.OPEN,
        },
        select: { assetId: true, matchedContent: true, metadata: true },
        take: 200,
      }),
      // Ports of other products read here: what is wrong up there is wrong
      // here too, however far up the chain it started.
      this.prisma.dataProductOutputPort.findMany({
        where: { backingAssetId: { in: ids } },
        select: {
          backingAssetId: true,
          dataProduct: {
            select: { name: true, healthStatus: true, healthSummary: true },
          },
        },
      }),
    ]);
    for (const port of upstreamPorts ?? []) {
      const up = port.dataProduct;
      if (!port.backingAssetId || !up) continue;
      if (up.healthStatus === 'healthy') continue;
      const { causes, measuredStatus } = parseHealthSummary(
        up.healthSummary,
        0,
        up.healthStatus,
      );
      // Said on its own when no cause names what is really wrong up there.
      const unexplained =
        measuredStatus !== 'healthy' &&
        !causes.some((cause) => cause.kind === 'upstream_quality');
      out.set(port.backingAssetId, [
        ...(out.get(port.backingAssetId) ?? []),
        ...(unexplained
          ? [
              {
                kind: 'upstream_quality' as const,
                table: up.name,
                rule: `Data Product is ${measuredStatus}`,
                detail: null,
              },
            ]
          : []),
        ...causes.map((cause) => ({
          ...cause,
          detail: `${cause.detail ? `${cause.detail}; ` : ''}via ${up.name}`,
        })),
      ]);
    }
    if (!failing.length) return out;
    const ruleIdOf = (metadata: unknown) =>
      metadata && typeof metadata === 'object'
        ? (metadata as Record<string, unknown>).ruleId
        : undefined;
    const ruleIds = failing
      .map((f) => ruleIdOf(f.metadata))
      .filter((id): id is string => typeof id === 'string');
    const [rules, tables] = await Promise.all([
      ruleIds.length
        ? this.prisma.qualityRule.findMany({
            where: { id: { in: ruleIds } },
            select: { id: true, name: true, key: true },
          })
        : Promise.resolve([] as { id: string; name: string; key: string }[]),
      this.catalog.tables(),
    ]);
    const ruleName = new Map(
      rules.map((r) => [r.id, r.name || r.key] as const),
    );
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    for (const finding of failing) {
      const ruleId = ruleIdOf(finding.metadata);
      const rule =
        (typeof ruleId === 'string' ? ruleName.get(ruleId) : undefined) ??
        'a quality rule';
      out.set(finding.assetId, [
        ...(out.get(finding.assetId) ?? []),
        {
          kind: 'upstream_quality',
          table: sqlOf.get(finding.assetId) ?? finding.assetId,
          rule,
          detail: causeDetail(finding.matchedContent, rule),
        },
      ]);
    }
    return out;
  }

  /** Tell the people who answer for a product where its certification went. */
  private async announceCertification(
    product: {
      id: string;
      name: string;
    },
    next: { state: CertificationState; reason: string | null },
    tell = true,
  ): Promise<void> {
    if (tell) {
      await this.notifier.dataProductCertification({
        dataProductId: product.id,
        dataProductName: product.name,
        state: next.state,
        reason: next.reason,
      });
    }
    void this.events?.record({
      type: 'data_product.certification_changed',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: product.id, name: product.name },
      data: {
        dataProductId: product.id,
        state: next.state,
        reason: next.reason,
      },
    });
  }

  /**
   * A certified product needs a certifier again (a major version, a table
   * nobody governs); a no-op for one that is not certified.
   */
  private async requireRecertification(
    productId: string,
    input: {
      majorVersion?: string | null;
      newUngovernedInputs?: string[];
      unknownLineagePorts?: string[];
    },
  ): Promise<void> {
    const product = await this.prisma.dataProduct.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        badge: true,
        ownerUserRef: true,
        stewardUserRefs: true,
        healthStatus: true,
        certificationState: true,
        certificationReason: true,
      },
    });
    if (!product) return;
    const next = nextCertification({
      badge: product.badge,
      state: product.certificationState,
      reason: product.certificationReason,
      healthStatus: product.healthStatus,
      ...input,
    });
    if (!next || next.state !== 'recertify') return;
    await this.prisma.dataProduct.update({
      where: { id: product.id },
      data: {
        certificationState: next.state,
        certificationReason: next.reason,
      },
    });
    await this.announceCertification(product, next);
  }

  /**
   * Recompute health for every Data Product owning any of the given Output Port
   * backing Assets, or reading them (triggered when ODCS quality runs finish or
   * rules change: an upstream table failing makes its products degraded).
   */
  async recomputeHealthForBackingAssets(
    backingAssetIds: readonly string[],
  ): Promise<void> {
    if (!backingAssetIds.length) return;
    const ids = [...new Set(backingAssetIds)];
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: {
        OR: [
          { backingAssetId: { in: ids } },
          { inputs: { hasSome: ids } },
          { lineageInputs: { hasSome: ids } },
        ],
      },
      select: { dataProductId: true },
    });
    const productIds = [...new Set(ports.map((p) => p.dataProductId))];
    const seen = new Set<string>();
    for (const productId of productIds) {
      await this.recomputeHealth(productId, { seen });
    }
  }

  /**
   * Re-verify owning-group read access across all Output Ports owned by
   * `groupId` (triggered whenever a group IAM grant is added or removed) and
   * recompute affected Data Product health rollups.
   */
  async reconcileOwningGroupAccess(groupId: string): Promise<void> {
    await this.reconcilePorts({ owningGroupId: groupId });
  }

  /** The same for one Data Product, after an owner answered or took it back. */
  async reconcileProductAccess(productId: string): Promise<void> {
    await this.reconcilePorts({ dataProductId: productId });
    this.catalog.invalidate();
    await this.recomputeHealth(productId);
  }

  private async reconcilePorts(
    where: Prisma.DataProductOutputPortWhereInput,
  ): Promise<void> {
    const ports = await this.prisma.dataProductOutputPort.findMany({
      where: { ...where, backingAssetId: { not: null } },
      include: {
        inputPorts: { where: { derivationMode: 'auto_derived' } },
        dataProduct: {
          select: {
            inputConsents: {
              where: {
                status: { in: [...CONSENT_GIVEN] },
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
              select: {
                assetId: true,
                status: true,
                approvedOwningGroupId: true,
              },
            },
          },
        },
      },
    });
    if (!ports.length) return;
    const externalTables = ports.some((p) => p.portType === 'external_table')
      ? (await this.catalog.tables()).tables
      : null;

    const queryableBy = new Map<string, Set<string>>();
    for (const groupId of new Set(
      ports.flatMap((port) => port.owningGroupId ?? []),
    )) {
      const catalog = await this.resolver.catalogForGroup(groupId);
      queryableBy.set(
        groupId,
        new Set(
          (catalog?.sources ?? []).flatMap((s) =>
            s.tables
              .filter((t) => t.canQuery && Boolean(t.location))
              .map((t) => t.assetId),
          ),
        ),
      );
    }

    const now = new Date();
    const productIds = new Set<string>();
    for (const port of ports) {
      productIds.add(port.dataProductId);
      let anyMissing = false;
      const queryable = queryableBy.get(port.owningGroupId ?? '');
      // Given to the team that ran it before a move: the table waits for its
      // owner to agree to this team, even if the team may read it on its own.
      const answers = port.dataProduct?.inputConsents ?? [];
      const waiting = new Set(
        answers
          .filter((c) => consentForOtherTeam(c, port.owningGroupId ?? ''))
          .map((c) => c.assetId),
      );
      const consented = new Set(
        answers.filter((c) => !waiting.has(c.assetId)).map((c) => c.assetId),
      );
      for (const ip of port.inputPorts) {
        if (!ip.sourceAssetId) continue;
        const hasAccess =
          !waiting.has(ip.sourceAssetId) &&
          (Boolean(queryable?.has(ip.sourceAssetId)) ||
            consented.has(ip.sourceAssetId));
        if (!hasAccess) anyMissing = true;
        if (hasAccess !== ip.owningGroupHasAccess) {
          await this.prisma.dataProductInputPort.update({
            where: { id: ip.id },
            data: { owningGroupHasAccess: hasAccess, lastCheckedAt: now },
          });
        }
      }
      // An external port: its table, its contracted columns and where they
      // come from, as the last scan left them.
      const contractWhy =
        port.portType === 'external_table'
          ? await this.refreshExternalPort(port, externalTables ?? [])
          : null;
      const why = anyMissing
        ? 'It may no longer read one or more of its Input Ports.'
        : contractWhy;
      if (why && (!port.unavailableAt || port.unavailableWhy !== why)) {
        await this.prisma.dataProductOutputPort.update({
          where: { id: port.id },
          data: {
            unavailableAt: port.unavailableAt ?? now,
            unavailableWhy: why,
          },
        });
      } else if (!why && port.unavailableAt) {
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

  /** External ports, after a scan: table, columns and lineage again. */
  async refreshExternalPorts(): Promise<void> {
    this.catalog.invalidate();
    await this.reconcilePorts({ portType: 'external_table' });
  }

  /**
   * Check an external port against the catalog as scanned now: the table and
   * every contracted column still there with the type the catalog gave it at
   * publish, and no contracted column (nor its rows) coming from a column
   * restricted upstream. Where the columns come from is updated, so masks
   * follow lineage found later. Returns why it cannot serve, or null.
   */
  private async refreshExternalPort(
    port: Pick<
      PortRow,
      | 'id'
      | 'targetAssetId'
      | 'targetColumns'
      | 'columns'
      | 'sqlDefinition'
      | 'lineageInputs'
      | 'lineageCoverage'
    >,
    tables: readonly Omit<CatalogTable, 'canQuery'>[],
  ): Promise<string | null> {
    const targetAssetId = port.targetAssetId;
    if (!targetAssetId) return 'It has no table to read.';
    const table = tables.find((t) => t.assetId === targetAssetId);
    const written = port.sqlDefinition?.match(/ FROM (\S+)$/)?.[1];
    if (!table) {
      return `${written ?? 'Its table'} is gone from the catalog: the source no longer has it, or it was not scanned.`;
    }
    const described = parseDatasetColumns(port.columns);
    const contracted = parseTargetColumns(port.targetColumns) ?? [
      ...described.map((c) => ({ name: c.name, type: null })),
    ];
    const drift = contractDrift(contracted, table.columns);
    if (drift.missing.length) {
      return `${table.sqlName} no longer has ${drift.missing.map((c) => `"${c}"`).join(', ')}.`;
    }
    if (drift.retyped.length) {
      return `${table.sqlName} changed the type of ${drift.retyped.map((c) => `"${c}"`).join(', ')}.`;
    }

    const traced = await traceLineage({
      targetAssetId,
      columns: described.map((c) => c.name),
      edgesInto: (ids) => this.flowEdgesInto(ids),
    });
    // Lineage found later adds masks and refusals; lineage the graph no
    // longer shows (a rescan lost an edge, the walk was cut short) takes
    // none away. Publishing the port again starts from the graph as it is.
    const lineage = grownLineage(port, described, traced);
    const changed =
      JSON.stringify(lineage.columns) !== JSON.stringify(described) ||
      JSON.stringify(lineage.inputs) !==
        JSON.stringify(port.lineageInputs ?? []) ||
      lineage.coverage !== (port.lineageCoverage ?? 'none');
    if (changed) {
      // Only the port as read: a publish in between keeps its own columns.
      const written = await this.prisma.dataProductOutputPort.updateMany({
        where: { id: port.id, sqlDefinition: port.sqlDefinition },
        data: {
          columns: lineage.columns as unknown as Prisma.InputJsonValue,
          lineageInputs: lineage.inputs,
          lineageCoverage: lineage.coverage,
        },
      });
      if (written.count) this.catalog.invalidate();
    }
    const columns = lineage.columns;

    const restricted = await this.restrictedColumns([
      targetAssetId,
      ...lineage.inputs,
    ]);
    const isRestricted = (u: { assetId: string; column: string }) =>
      Boolean(restricted.get(u.assetId)?.has(u.column.toLowerCase()));
    const returned = columns.filter((c) => c.upstreams.some(isRestricted));
    if (returned.length) {
      return `${returned.map((c) => `"${c.name}"`).join(', ')} ${returned.length === 1 ? 'comes' : 'come'} from a restricted column: a Data Product may not share it. Publish the port again without ${returned.length === 1 ? 'it' : 'them'}.`;
    }
    if (traced.indirect.some(isRestricted)) {
      return "Its table is built by filtering, joining or grouping on a restricted column upstream: its rows tell that column's values, so a Data Product may not share it.";
    }
    return null;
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

  async findProductOrThrow(idOrSlug: string) {
    const row = await this.prisma.dataProduct.findFirst({
      where: isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
      include: { outputPorts: true },
    });
    if (!row) throw new NotFoundException('No Data Product has this id.');
    return row;
  }

  async mayEditProduct(
    product: {
      ownerUserRef: string;
      stewardUserRefs: string[];
      owningGroupId: string | null;
    },
    person: ClsPerson,
  ): Promise<boolean> {
    if (await this.mayManageProduct(product, person)) return true;
    return (
      product.owningGroupId !== null &&
      person.groupIds.includes(product.owningGroupId) &&
      (await this.can('data_product.publish'))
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
      portId?: string;
      /** The port is there as a draft and goes live now. */
      launchesDraft?: boolean;
      /** The version this copy serves at its own address. */
      versionId?: string;
      /** Its owners, masks and row rules hold for the new table as well. */
      protectedLike?: string | null;
      sqlGatewayOverride?: boolean | null;
      slug: string;
      sourceId: string;
      portName: string;
      displayName: string;
      description: string;
      owningGroupId: string;
      isRequiredForHealth: boolean;
      sampleQueries?: { title: string; sql: string }[];
      context?: unknown;
      prepared: PreparedPort;
      person: ClsPerson;
      actorRef: string;
    },
  ): Promise<{ portId: string; backingAssetId: string }> {
    const backingAssetId = randomUUID();
    const portId = params.portId ?? randomUUID();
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
        checksum: checksum(params.prepared.sqlDefinition),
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
          columns: params.prepared.columns,
          portType: externalPortFields(params.prepared).portType,
        }),
      },
    });

    const portData = {
      displayName: params.displayName,
      description: params.description,
      ...externalPortFields(params.prepared),
      backingAssetId,
      owningGroupId: params.owningGroupId,
      sqlDefinition: params.prepared.sqlDefinition,
      inputs: params.prepared.inputIds,
      columns: params.prepared.columns as unknown as Prisma.InputJsonValue,
      lineage: params.prepared.lineage as unknown as Prisma.InputJsonValue,
      isRequiredForHealth: params.isRequiredForHealth,
      sampleQueries: defaultSamples,
      ...(params.context !== undefined
        ? { context: parseGuidance(params.context) as Prisma.InputJsonValue }
        : {}),
      ...(params.versionId ? { versionId: params.versionId } : {}),
      ...(params.sqlGatewayOverride != null
        ? { sqlGatewayOverride: params.sqlGatewayOverride }
        : {}),
      runtimeStatus: 'ok',
      updatedBy: params.actorRef,
    };
    if (params.launchesDraft) {
      const launched = await tx.dataProductOutputPort.updateMany({
        where: { id: portId, backingAssetId: null },
        data: portData,
      });
      if (!launched.count) {
        throw new ConflictException(
          'Someone else just published this Output Port.',
        );
      }
    } else {
      await tx.dataProductOutputPort.create({
        data: {
          id: portId,
          dataProductId: params.productId,
          portName: params.portName,
          createdBy: params.actorRef,
          ...portData,
        },
      });
    }

    await this.createInputPortsTx(
      tx,
      params.productId,
      portId,
      params.prepared,
    );

    if (params.protectedLike) {
      await this.copyProtectionTx(tx, params.protectedLike, backingAssetId);
      return { portId, backingAssetId };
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

  /**
   * Run the checks for one SQL definition: what it reads and returns, what
   * speaks against publishing it, and whose approval is missing. The SQL is
   * described with every table the person can see, so that a missing right
   * is told as such; describing returns columns, never rows.
   */
  private async inspectPort(
    sqlInput: unknown,
    context: {
      product: ConsentProduct | null;
      owningGroupId: string | null;
      person: ClsPerson;
      /** The product's build kind; read from the product when not given. */
      buildKind?: string;
      /** An external port: where the table is built, when given now. */
      external?: ExternalSpec | null;
      /** The columns the result table promises. */
      result?: readonly ResultContractColumn[];
    },
    existingPortId?: string,
  ): Promise<{
    prepared: PreparedPort;
    inputs: DataProductInputPortDto[];
    problems: string[];
    /** Worth knowing, but no reason to refuse it. */
    warnings: string[];
  }> {
    const sqlDefinition = this.validateSql(sqlInput);
    const { person, owningGroupId } = context;
    const [tables, mine, self] = await Promise.all([
      this.catalog.tables(),
      this.catalog.catalog(),
      this.catalog.requestPrincipal(),
    ]);
    const visible = mine.sources.flatMap((s) => s.tables);
    const described = await this.runs.describe(sqlDefinition, {
      principal: withConsentedAssets(
        self,
        visible.map((t) => t.assetId),
      ),
    });
    if ('error' in described) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: described.error.code,
        message: described.error.message,
      });
    }
    const resolvedInputs = await this.resolveInputTables(
      described.description.tables,
      tables.tables,
      existingPortId,
    );
    const { inputKinds, problems, chainDepth: depth } = resolvedInputs;
    // A workflow's code does not say which columns it used, and its owner
    // could change it: the owners behind a result are asked for all of them.
    const behind = await this.tablesBehind(resolvedInputs.inputIds);
    const inputIds = [...resolvedInputs.inputIds, ...behind];
    for (const id of behind) inputKinds.set(id, { kind: 'catalog_asset' });
    const sqlOf = new Map(tables.tables.map((t) => [t.assetId, t.sqlName]));
    const bySql = new Map(tables.tables.map((t) => [t.sqlName, t.assetId]));
    let columns = datasetColumns(
      described.description.columns,
      described.description.lineage,
      (name) => bySql.get(name),
    );
    if (!inputIds.length) {
      problems.push('An Output Port must read at least one table.');
    }

    // An external port reads named columns of one scanned table. Where that
    // table comes from is read from the lineage graph: upstream masks and
    // restricted columns carry to the port, nobody upstream is asked.
    const buildKind =
      context.buildKind ?? (await this.buildKindOf(context.product?.id));
    let external: PreparedExternal | undefined;
    let lineageIndirect: { assetId: string; column: string }[] = [];
    if (sharesTables(buildKind)) {
      const target =
        resolvedInputs.inputIds.length === 1
          ? tables.tables.find((t) => t.assetId === inputIds[0])
          : undefined;
      const named = target
        ? parseExternalPortSql(sqlDefinition, target.sqlName)
        : null;
      if (
        !target ||
        !named ||
        inputKinds.get(target.assetId)?.kind !== 'catalog_asset'
      ) {
        problems.push(
          'An external Data Product shares named columns of one scanned table: pick the table and its columns.',
        );
      } else {
        const traced = await traceLineage({
          targetAssetId: target.assetId,
          columns: columns.map((c) => c.name),
          edgesInto: (ids) => this.flowEdgesInto(ids),
        });
        columns = columns.map((column) => {
          const more = (
            traced.upstreamsOf.get(column.name.toLowerCase()) ?? []
          ).filter(
            (u) =>
              !column.upstreams.some(
                (x) =>
                  x.assetId === u.assetId &&
                  x.column.toLowerCase() === u.column,
              ),
          );
          return more.length
            ? { ...column, upstreams: [...column.upstreams, ...more] }
            : column;
        });
        lineageIndirect = traced.indirect;
        const provenance =
          context.external ?? (await this.provenanceOf(existingPortId));
        external = {
          targetAssetId: target.assetId,
          columns: named,
          transformationUrl: provenance?.transformationUrl ?? null,
          linkedAssetId: provenance?.linkedAssetId ?? null,
          lineageInputs: traced.assetIds,
          lineageCoverage: traced.coverage,
          targetColumns: named.map((name) => ({
            name,
            type:
              target.columns.find(
                (c) => c.name.toLowerCase() === name.toLowerCase(),
              )?.type ?? null,
          })),
        };
      }
    } else if (context.external) {
      problems.push(
        'This Data Product runs SQL in Classifyre. To share a table built elsewhere, create an external Data Product.',
      );
    }

    // One answer per product and table: what the other ports return of it
    // is part of what the owner agrees to, or an approval for one port would
    // drop the columns of another.
    const usage = await this.withOtherPorts(
      context.product?.id ?? null,
      existingPortId,
      new Map([
        ...columnsUsed(columns, inputIds),
        ...behind.map((id) => [id, null] as const),
      ]),
    );
    const consents = await this.viewsOf(
      await this.consents.evaluate(
        { id: context.product?.id ?? null, owningGroupId },
        inputIds,
        person,
        false,
        usage,
      ),
      person,
    );
    const statusOf = (id: string) =>
      consents.get(id)?.consent.status ?? 'not_required';
    const asked = inputIds.filter((id) => statusOf(id) !== 'not_required');
    // As the group will read them once the owners agreed: a table that stays
    // unreadable then (no row rule, nothing to mask it) is told now.
    const groupCatalog = owningGroupId
      ? await this.resolver.catalogForGroup(owningGroupId, asked)
      : null;
    if (owningGroupId && !groupCatalog) {
      problems.push(
        "The owning group is not a group of this workspace's tenant.",
      );
    }
    const inputs = await this.previewInputViews(inputIds, {
      tables: tables.tables,
      sources: tables.sources,
      groupCatalog: owningGroupId ? (groupCatalog ?? emptyCatalog()) : null,
      person,
      consents,
    });

    if (
      inputs.some((input) => !input.youGovern) &&
      !(await this.can('data_product.publish'))
    ) {
      problems.push(
        'Publishing a Data Product needs the Data product publisher role, or owning or stewarding every Input Port table.',
      );
    }
    const readable = new Set(
      visible.filter((t) => t.canQuery).map((t) => t.assetId),
    );
    const notMine = inputs.filter(
      (input) =>
        statusOf(input.assetId) === 'not_required' &&
        !readable.has(input.assetId),
    );
    if (notMine.length) {
      problems.push(
        `You cannot query ${notMine.map((i) => i.sqlName).join(', ')}. Nobody owns it, so nobody can approve it: you need read access yourself.`,
      );
    }
    const refused = inputs.filter((i) => statusOf(i.assetId) === 'rejected');
    // A refused change keeps the approval: say which columns were refused.
    const refusedChange = (id: string) => {
      const consent = consents.get(id)?.consent;
      return consent?.change?.refused ? consent : null;
    };
    const tableRefused = refused.filter((i) => !refusedChange(i.assetId));
    if (tableRefused.length) {
      problems.push(
        `The owner does not allow the use of ${tableRefused.map((i) => i.sqlName).join(', ')}. Remove it, or ask again.`,
      );
    }
    for (const input of refused) {
      const consent = refusedChange(input.assetId);
      if (!consent) continue;
      const approved = new Set(consent.approvedColumns ?? []);
      const added = (consent.change?.columns ?? []).filter(
        (c) => !approved.has(c),
      );
      const note = consent.change?.refusedNote;
      problems.push(
        added.length
          ? `The owner of ${input.sqlName} did not agree to ${added.join(', ')}${note ? ` ("${note}")` : ''}. Leave ${added.length > 1 ? 'them' : 'it'} out, or ask again.`
          : `The owner of ${input.sqlName} did not agree to this change${note ? ` ("${note}")` : ''}. Undo it, or ask again.`,
      );
    }
    if (owningGroupId && groupCatalog) {
      const missing = inputs.filter((input) => input.groupCanQuery === false);
      if (missing.length) {
        problems.push(
          `The owning group cannot query ${missing.map((m) => m.sqlName).join(', ')}: give it access first.`,
        );
      }
      problems.push(...rowProblems(inputs.filter((i) => i.groupCanQuery)));
    }
    const governed = new Set(
      inputs.filter((i) => i.youGovern).map((i) => i.assetId),
    );
    const restricted = await this.restrictedColumns([
      ...inputIds,
      ...(external?.lineageInputs ?? []),
    ]);
    // Upstream of an external table: a restricted column that shaped its
    // rows (a filter, join or grouping) tells its values through them.
    const shapedBy = [
      ...new Set(
        lineageIndirect
          .filter((u) => restricted.get(u.assetId)?.has(u.column))
          .map((u) => sqlOf.get(u.assetId) ?? u.assetId),
      ),
    ];
    if (shapedBy.length) {
      problems.push(
        `The table is built by filtering, joining or grouping on a restricted column of ${shapedBy.join(', ')}: its rows tell that column's values, so a Data Product may not share it.`,
      );
    }
    // Linked only as a whole table: which column comes from a restricted
    // one cannot be told. The table's own classification protects it; say
    // so instead of leaving it unsaid.
    const lineageWarnings: string[] = [];
    const lineageRestricted = (external?.lineageInputs ?? []).filter(
      (id) => (restricted.get(id)?.size ?? 0) > 0,
    );
    const wholeTable = lineageRestricted.filter(
      (id) => !columns.some((c) => c.upstreams.some((u) => u.assetId === id)),
    );
    // Column lineage for some columns says nothing about the others.
    const unexplained = external
      ? columns.filter(
          (c) => !c.upstreams.some((u) => u.assetId !== external.targetAssetId),
        )
      : [];
    if (wholeTable.length) {
      lineageWarnings.push(
        `Lineage links ${wholeTable.map((id) => sqlOf.get(id) ?? id).join(', ')} to this table only as a whole, and ${wholeTable.length === 1 ? 'it has' : 'they have'} restricted columns: whether a shared column comes from one cannot be told. Only this table's own classification and masks protect it.`,
      );
    } else if (lineageRestricted.length && unexplained.length) {
      lineageWarnings.push(
        `Lineage does not say where ${unexplained.map((c) => `"${c.name}"`).join(', ')} ${unexplained.length === 1 ? 'comes' : 'come'} from, and ${lineageRestricted.map((id) => sqlOf.get(id) ?? id).join(', ')} ${lineageRestricted.length === 1 ? 'has' : 'have'} restricted columns: only this table's own classification and masks protect ${unexplained.length === 1 ? 'it' : 'them'}.`,
      );
    }
    const returned = restrictedProblems({
      columns,
      inputIds,
      restricted,
      sqlOf,
      governs: (id) => governed.has(id),
      built: external ? 'external' : 'sql',
    });
    problems.push(...returned);
    // Not returned is not enough: filtered, joined or grouped on, a
    // restricted column still tells its values through the rows. The
    // product's team reads without them, so described that way the query
    // must still work. Only those who see such columns can name them.
    const withRestricted = inputIds.filter(
      (id) => governed.has(id) && (restricted.get(id)?.size ?? 0) > 0,
    );
    if (!returned.length && withRestricted.length) {
      const without = await this.runs.describe(sqlDefinition, {
        principal: {
          ...withConsentedAssets(
            self,
            visible.map((t) => t.assetId),
          ),
          readsRestricted: false,
        },
      });
      if ('error' in without) {
        problems.push(
          `The query uses a restricted column of ${withRestricted.map((id) => sqlOf.get(id) ?? id).join(', ')} to filter, join or group: a Data Product may not read it at all, since its rows would tell the values. Leave it out. (${without.error.message})`,
        );
      }
    }

    const promised = context.result ?? [];
    problems.push(...resultProblems(promised, columns));
    const notes = resultNotes(promised, columns);

    return {
      prepared: {
        sqlDefinition,
        inputIds,
        inputKinds,
        inputNames: inputIds.map((id) => sqlOf.get(id) ?? id),
        columns,
        lineage: described.description.lineage,
        sqlOf,
        waitingFor: inputIds.filter((id) => statusOf(id) === 'pending'),
        usage,
        ...(external ? { external } : {}),
        ...(notes.length ? { notes } : {}),
      },
      inputs,
      problems,
      warnings: [chainWarning(depth), ...lineageWarnings].filter(
        (w): w is string => Boolean(w),
      ),
    };
  }

  /** {@link columnsUsed} with what the product's other live ports return. */
  private async withOtherPorts(
    productId: string | null,
    portId: string | undefined,
    usage: Map<string, string[] | null>,
  ): Promise<Map<string, string[] | null>> {
    if (!productId || !usage.size) return usage;
    const others = await this.prisma.dataProductOutputPort.findMany({
      where: {
        dataProductId: productId,
        versionId: null,
        ...(portId ? { id: { not: portId } } : {}),
      },
      select: { columns: true, inputs: true },
    });
    const out = new Map(usage);
    for (const [assetId, mine] of usage) {
      const readers = (others ?? []).filter((op) =>
        (op.inputs ?? []).includes(assetId),
      );
      if (!readers.length) continue;
      const theirs = columnsUsed(
        readers.flatMap((op) => parseDatasetColumns(op.columns)),
        [assetId],
      ).get(assetId);
      out.set(
        assetId,
        mine === null || theirs === null
          ? null
          : [...new Set([...mine, ...(theirs ?? [])])].sort(),
      );
    }
    return out;
  }

  /** Per input, the names (lower case) of its columns a steward restricted. */
  private async restrictedColumns(
    inputIds: readonly string[],
  ): Promise<Map<string, Set<string>>> {
    const out = new Map<string, Set<string>>();
    if (!inputIds.length) return out;
    const rows = await this.prisma.assetColumnAnnotation.findMany({
      where: { assetId: { in: [...inputIds] }, access: 'restrict' },
      select: { assetId: true, columnName: true },
    });
    for (const row of rows) {
      const names = out.get(row.assetId) ?? new Set<string>();
      names.add(row.columnName.toLowerCase());
      out.set(row.assetId, names);
    }
    return out;
  }

  /** The columns a posted canvas promises; a canvas that cannot be read promises none. */
  private resultOf(spec: unknown): ResultContractColumn[] {
    const parsed = VisualQuerySpecSchema.safeParse(spec ?? {});
    return parsed.success ? declaredColumnsOf(parsed.data) : [];
  }

  /** {@link inspectPort}, refusing on any problem; missing consent is not one. */
  private async preparePort(
    sql: unknown,
    context: {
      product: ConsentProduct | null;
      owningGroupId: string;
      person: ClsPerson;
      buildKind?: string;
      external?: ExternalSpec | null;
      result?: readonly ResultContractColumn[];
    },
    existingPortId?: string,
  ): Promise<PreparedPort> {
    const { prepared, problems } = await this.inspectPort(
      sql,
      context,
      existingPortId,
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
    return prepared;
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
    /** Products on the longest chain down to tables, this one included. */
    chainDepth: number;
  }> {
    const problems: string[] = [];
    let depth = 1;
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
      const byAsset = new Map<string | null, string>(
        upstreamPorts.map((p) => [p.backingAssetId, p.id] as const),
      );
      for (const aid of portAssetIds) {
        const upId = byAsset.get(aid);
        inputKinds.set(aid, {
          kind: 'upstream_output_port',
          ...(upId ? { upstreamPortId: upId } : {}),
        });
      }
      if (upstreamPorts.length) {
        const edges = await this.prisma.dataProductInputPort.findMany({
          where: {
            upstreamOutputPortId: { not: null },
            outputPortId: { not: null },
          },
          select: { outputPortId: true, upstreamOutputPortId: true },
        });
        const upstreamOf = new Map<string, string[]>();
        for (const e of edges) {
          if (!e.outputPortId || !e.upstreamOutputPortId) continue;
          upstreamOf.set(e.outputPortId, [
            ...(upstreamOf.get(e.outputPortId) ?? []),
            e.upstreamOutputPortId,
          ]);
        }
        // The port's own products below count too: reading further up from
        // the middle of a chain lengthens the chain under it as well.
        depth =
          chainDepth(
            upstreamPorts.map((p) => p.id),
            upstreamOf,
          ) + productsBelow(existingPortId, upstreamOf);
        const tooLong = chainProblem(depth);
        if (tooLong) problems.push(tooLong);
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
      chainDepth: depth,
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

  private async grantGroupInternal(
    principal: Principal,
    productId: string,
    input: CreateDataProductGrantDto,
  ): Promise<string> {
    if (typeof input?.groupId !== 'string' || !input.groupId.trim()) {
      throw new BadRequestException('Provide a groupId to grant access to.');
    }
    const role = input.role ?? 'data-reader';
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const actorRef = this.actors.current().ref ?? null;

    // A draft port gets its grants when it is published.
    const ports = (
      await this.prisma.dataProductOutputPort.findMany({
        where: { dataProductId: productId },
        select: { backingAssetId: true },
      })
    ).filter(isLive);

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
    const ports = (
      await this.prisma.dataProductOutputPort.findMany({
        where: { dataProductId: productId },
        select: {
          backingAssetId: true,
          sqlGatewayOverride: true,
          inputs: true,
        },
      })
    ).filter(isLive);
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
      consents: ReadonlyMap<string, ConsentView>;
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
    const terms = (await this.can('glossary.view'))
      ? await termsOfAssets(this.prisma, inputIds)
      : new Map<string, TermRef[]>();
    return tables.map((table) => ({
      terms: terms.get(table.assetId) ?? [],
      inputKind: context.consents.get(table.assetId)?.kind ?? 'catalog_asset',
      consent: context.consents.get(table.assetId)?.consent ?? NO_CONSENT,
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
      consents: ReadonlyMap<string, ConsentView>;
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
            evidence: { sql: prepared.sqlDefinition },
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
    columns: DatasetColumn[];
    /** Set when the version it serves is retired: nobody can read it then. */
    retiredVersion?: string;
    portType?: string;
  }): Prisma.InputJsonValue {
    return {
      data_product_id: input.productId,
      product_slug: input.slug,
      output_port_id: input.portId,
      backing_asset_id: input.backingAssetId,
      port_name: input.portName,
      port_type: input.portType ?? 'live_sql',
      table_name: input.portName,
      table_type: 'DATA_PRODUCT_OUTPUT',
      columns: input.columns.map((c) => ({ name: c.name, type: c.type })),
      ...(input.retiredVersion
        ? { retired_version: input.retiredVersion }
        : {}),
    };
  }

  recordAudit(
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
    const id = sqlIdentifier(value.trim(), 'dp');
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

  /**
   * A port runs as its Data Product's owning group: consent, masks and
   * access are given to that one team, so a port never names another one.
   * Move the Data Product instead.
   */
  private portTeam(
    product: { owningGroupId: string | null },
    requested: unknown,
  ): string | null {
    if (requested === undefined || requested === null || requested === '') {
      return product.owningGroupId;
    }
    const groupId = this.validateGroupId(requested);
    if (groupId !== product.owningGroupId) {
      throw new BadRequestException(
        product.owningGroupId
          ? "An Output Port runs as its Data Product's owning group. To hand it to another group, move the Data Product."
          : 'Claim the proposal for a group first.',
      );
    }
    return groupId;
  }

  private validateGroupId(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException('Select an owning group.');
    }
    return value.trim();
  }
}

export type ProductRow = Prisma.DataProductGetPayload<{
  include: { outputPorts: true };
}>;
export type PortRow = ProductRow['outputPorts'][number];
export type VersionRow = Prisma.DataProductVersionGetPayload<object>;

interface ConsentView {
  kind: string;
  consent: DataProductInputConsentDto;
}

const NO_CONSENT: DataProductInputConsentDto = {
  status: 'not_required',
  reason: 'ungoverned',
  basisRole: null,
  basis: null,
  deciders: [],
  requestedBy: null,
  requestedAt: null,
  decidedBy: null,
  decidedAt: null,
  note: null,
  canDecide: false,
  expiresAt: null,
  approvedColumns: null,
  change: null,
};

/** Published: there is a table readers query. */
export function isLive<T extends { backingAssetId: string | null }>(
  port: T,
): port is T & { backingAssetId: string } {
  return port.backingAssetId !== null;
}

/** An output port, live or of a snapshot, as the metrics see it. */
/** The names people see, also of ports that are gone from a version. */
const portNamesOf = (row: Pick<ProductRow, 'outputPorts'>) => (id: string) =>
  row.outputPorts.find((port) => port.id === id)?.displayName ?? '';

export function semanticPortOf(port: {
  id: string;
  portName: string;
  displayName: string;
  columns: unknown;
}): SemanticPort {
  return {
    id: port.id,
    portName: port.portName,
    displayName: port.displayName || port.portName,
    columns: parseDatasetColumns(port.columns).map(({ name, type }) => ({
      name,
      type,
    })),
  };
}

/** The live ports before and after a release. */
function portsAround(row: ProductRow, input: ReleaseInput) {
  const live = row.outputPorts.filter(isPort).filter(isLive);
  const before = live.map(semanticPortOf);
  const changed = new Map(
    input.changes.flatMap((change) =>
      change.port ? [[change.port.id, change] as const] : [],
    ),
  );
  const after = [
    ...before.filter(
      (port) => port.id !== input.removed?.id && !changed.has(port.id),
    ),
    ...[...changed].map(([id, change]) =>
      semanticPortOf({
        id,
        portName: change.portName,
        displayName: change.displayName,
        columns: change.prepared.columns,
      }),
    ),
  ];
  return { before, after };
}

const BUMPS: readonly VersionBump[] = ['patch', 'minor', 'major'];
const higherBump = (a: VersionBump, b: VersionBump): VersionBump =>
  BUMPS[Math.max(BUMPS.indexOf(a), BUMPS.indexOf(b))];

const jsonOf = (value: ProductSemantics) =>
  value as unknown as Prisma.InputJsonValue;

/** A port of the product, not the copy that serves one of its versions. */
export function isPort(port: { versionId?: string | null }): boolean {
  return !port.versionId;
}

/** Its draft says something readers have in no version yet. */
function isChanged(
  port: Pick<PortRow, 'id' | 'backingAssetId' | 'draft' | 'sqlDefinition'>,
  versions: readonly Pick<VersionRow, 'version' | 'portsSnapshot'>[],
): boolean {
  const draft = parsePortDraft(port.draft);
  const published = [...versions]
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, 1)
    .flatMap((v) => parseVersionPorts(v.portsSnapshot))
    .find((p) => p.id === port.id)?.sql;
  if (draft && published && sameSql(draft.sql, published)) return false;
  if (port.backingAssetId === null) return true;
  return draft !== null && !sameSql(draft.sql, port.sqlDefinition);
}

/** A name or number someone else took in the meantime. */
function isTaken(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function portRelease(
  port: PortRow,
  owningGroupId: string,
  prepared: PreparedPort,
): PortRelease {
  return {
    port,
    portName: port.portName,
    displayName: port.displayName,
    description: port.description,
    owningGroupId,
    isRequiredForHealth: port.isRequiredForHealth,
    sampleQueries: parseSampleQueries(port.sampleQueries),
    prepared,
  };
}

/** A port's draft after its SQL was written somewhere else. */
function draftOf(
  prepared: PreparedPort,
  draft: Prisma.JsonValue,
): PortDraft | undefined {
  const now = parsePortDraft(draft);
  if (!now || sameSql(now.sql, prepared.sqlDefinition)) return undefined;
  return {
    ...now,
    sql: prepared.sqlDefinition,
    sqlEdited: true,
    inputs: prepared.inputIds,
  };
}

function snapshotOf(port: Omit<VersionPort, 'portType'>): VersionPort {
  return { ...port, portType: 'live_sql' };
}

const versionSnapshot = (ports: VersionPort[]) =>
  ({
    outputPorts: [...ports].sort((a, b) =>
      a.portName.localeCompare(b.portName),
    ),
  }) as unknown as Prisma.InputJsonValue;

function groupOf(
  id: string | null,
  names: ReadonlyMap<string, string>,
): { id: string; name: string } | null {
  return id ? { id, name: names.get(`group:${id}`) ?? id } : null;
}

function parsePortDraft(value: Prisma.JsonValue | undefined): PortDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const spec = VisualQuerySpecSchema.safeParse(value.spec ?? {});
  return {
    spec: spec.success ? spec.data : EMPTY_VISUAL_QUERY_SPEC,
    sql: typeof value.sql === 'string' ? value.sql : '',
    sqlEdited: value.sqlEdited === true,
    inputs: Array.isArray(value.inputs)
      ? value.inputs.filter((id): id is string => typeof id === 'string')
      : [],
    ...externalOfDraft(value.external),
  };
}

/** The table and columns an external port's draft was written from. */
function externalOfDraft(value: Prisma.JsonValue | undefined): {
  external?: ExternalSpec;
} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const targetAssetId =
    typeof value.targetAssetId === 'string' ? value.targetAssetId : '';
  const columns = Array.isArray(value.columns)
    ? value.columns.filter((c): c is string => typeof c === 'string')
    : [];
  if (!targetAssetId || !columns.length) return {};
  return {
    external: {
      targetAssetId,
      columns,
      transformationUrl:
        typeof value.transformationUrl === 'string'
          ? value.transformationUrl
          : null,
      linkedAssetId:
        typeof value.linkedAssetId === 'string' ? value.linkedAssetId : null,
    },
  };
}

/** The contracted columns with the catalog's types, as kept at publish. */
function parseTargetColumns(
  value: Prisma.JsonValue | null | undefined,
): { name: string; type: string | null }[] | null {
  if (!Array.isArray(value)) return null;
  const out = value.flatMap((item) =>
    item &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    typeof item.name === 'string'
      ? [
          {
            name: item.name,
            type: typeof item.type === 'string' ? item.type : null,
          },
        ]
      : [],
  );
  return out.length ? out : null;
}

const buildKindOf = (value?: string): 'live_sql' | 'external' | 'workflow' =>
  value === 'external' || value === 'workflow' ? value : 'live_sql';

/**
 * Its ports read named columns of one finished table, whoever builds it: a
 * pipeline outside Classifyre or a workflow inside.
 */
const sharesTables = (buildKind?: string): boolean =>
  buildKind === 'external' || buildKind === 'workflow';

/** What an external port reads and where it is built; null for a live query. */
function externalView(
  op: Pick<
    PortRow,
    | 'portType'
    | 'targetAssetId'
    | 'transformationUrl'
    | 'linkedAssetId'
    | 'lineageInputs'
    | 'lineageCoverage'
    | 'columns'
    | 'sqlDefinition'
  >,
  draft: PortDraft | null,
  sqlOf: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
): ExternalPortViewDto | null {
  const targetAssetId =
    op.targetAssetId ?? draft?.external?.targetAssetId ?? null;
  if (op.portType !== 'external_table' || !targetAssetId) return null;
  const live = parseDatasetColumns(op.columns).map((c) => c.name);
  const nameOf = (id: string) => sqlOf.get(id) ?? names.get(id) ?? id;
  // A table gone from the catalog keeps the name its SQL was written with.
  const writtenFrom = op.sqlDefinition?.match(/ FROM (\S+)$/)?.[1] ?? null;
  return {
    targetAssetId,
    targetTable: sqlOf.get(targetAssetId) ?? writtenFrom,
    columns: live.length ? live : (draft?.external?.columns ?? []),
    transformationUrl:
      op.transformationUrl ?? draft?.external?.transformationUrl ?? null,
    linkedAsset: op.linkedAssetId
      ? { assetId: op.linkedAssetId, name: nameOf(op.linkedAssetId) }
      : null,
    lineageCoverage:
      op.lineageCoverage === 'column' || op.lineageCoverage === 'table'
        ? op.lineageCoverage
        : 'none',
    builtFrom: op.lineageInputs.map((id) => ({
      assetId: id,
      name: nameOf(id),
    })),
  };
}

/** The columns an external port's definition sets; live ones clear them. */
function externalPortFields(prepared: PreparedPort) {
  const external = prepared.external;
  return external
    ? {
        portType: 'external_table',
        targetAssetId: external.targetAssetId,
        transformationUrl: external.transformationUrl,
        linkedAssetId: external.linkedAssetId,
        lineageInputs: external.lineageInputs,
        lineageCoverage: external.lineageCoverage,
        targetColumns:
          external.targetColumns as unknown as Prisma.InputJsonValue,
      }
    : {
        portType: 'live_sql',
        targetAssetId: null,
        transformationUrl: null,
        linkedAssetId: null,
        lineageInputs: [],
        lineageCoverage: null,
        targetColumns: Prisma.DbNull,
      };
}

function draftInputsOf(
  ports: readonly { draft: Prisma.JsonValue }[],
): string[] {
  return [
    ...new Set(ports.flatMap((op) => parsePortDraft(op.draft)?.inputs ?? [])),
  ];
}

/** The tables a product reads: its live ports', and what a first draft plans. */
export function countInputs(
  live: readonly (string | null)[],
  ports: readonly { backingAssetId: string | null; draft: Prisma.JsonValue }[],
): number {
  return new Set([
    ...live.filter((id) => id !== null),
    ...draftInputsOf(ports.filter((port) => !isLive(port))),
  ]).size;
}

function draftPortData(input: {
  dataProductId: string;
  portName: string;
  displayName: string;
  description: string;
  owningGroupId: string | null;
  draft: PortDraft;
  context?: unknown;
  sampleQueries?: { title: string; sql: string }[];
  actorRef: string;
  /** The product's build kind: an external product's port is external even before it names a table. */
  buildKind: string;
}): Prisma.DataProductOutputPortUncheckedCreateInput {
  const { draft, actorRef, context, sampleQueries, buildKind, ...rest } = input;
  return {
    ...rest,
    ...(draft.external
      ? {
          portType: 'external_table',
          targetAssetId: draft.external.targetAssetId,
          transformationUrl: draft.external.transformationUrl,
          linkedAssetId: draft.external.linkedAssetId,
        }
      : sharesTables(buildKind)
        ? { portType: 'external_table' }
        : {}),
    context: parseGuidance(context) as Prisma.InputJsonValue,
    sampleQueries: sampleQueries ?? [],
    draft: draft as unknown as Prisma.InputJsonValue,
    draftVersion: 1,
    runtimeStatus: 'draft',
    createdBy: actorRef,
    updatedBy: actorRef,
  };
}

function firstVersionData(
  dataProductId: string,
  port: {
    id: string;
    portName: string;
    displayName: string;
    description: string;
    prepared: PreparedPort;
  },
  publishedBy: string,
): Prisma.DataProductVersionUncheckedCreateInput {
  const { prepared, ...about } = port;
  return {
    dataProductId,
    version: '1.0.0',
    mainSince: new Date(),
    changeSummary: `Initial release with Output Port "${port.portName}".`,
    portsSnapshot: versionSnapshot([
      snapshotOf({
        ...about,
        revision: 1,
        sql: prepared.sqlDefinition,
        columns: prepared.columns,
        inputs: prepared.inputIds,
      }),
    ]),
    odpsManifest: {},
    publishedBy,
  };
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
  /** The stored status, for summaries from before `measuredStatus`. */
  fallbackStatus: string,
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
    measuredStatus:
      DATA_PRODUCT_HEALTH_STATUSES.find((s) => s === obj.measuredStatus) ??
      DATA_PRODUCT_HEALTH_STATUSES.find((s) => s === fallbackStatus) ??
      'healthy',
    causes: Array.isArray(obj.causes)
      ? obj.causes.flatMap((c): HealthCause[] => {
          if (!c || typeof c !== 'object') return [];
          const v = c as Record<string, unknown>;
          const kind = HEALTH_CAUSE_KINDS.find((k) => k === v.kind);
          return kind &&
            typeof v.table === 'string' &&
            typeof v.rule === 'string'
            ? [
                {
                  kind,
                  table: v.table,
                  rule: v.rule,
                  detail: typeof v.detail === 'string' ? v.detail : null,
                },
              ]
            : [];
        })
      : [],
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

/** While deprecated: when it retires and what to use instead. */
function sunsetView(
  row: {
    lifecycleStatus: string;
    sunsetAt: Date | null;
    replacementProductId: string | null;
    deprecationNote: string | null;
  },
  replacements: ReadonlyMap<string, { id: string; slug: string; name: string }>,
): DataProductSunsetDto | null {
  if (row.lifecycleStatus !== 'deprecated' || !row.sunsetAt) return null;
  return {
    at: row.sunsetAt,
    replacement: row.replacementProductId
      ? (replacements.get(row.replacementProductId) ?? null)
      : null,
    note: row.deprecationNote,
  };
}

/** While certified: whether the certification holds right now. */
function certificationView(row: {
  badge: string;
  certificationState: string | null;
  certificationReason: string | null;
}): DataProductCertificationDto | null {
  if (row.badge !== 'certified') return null;
  return {
    state: row.certificationState ?? 'active',
    reason: row.certificationReason,
  };
}

/** The major number of a SemVer string (0 when unreadable). */
/** Who retires a product at its end date. */
const SUNSET_ACTOR = 'system:data-products';

/** The period "who uses this" counts reads over. */
const CONSUMER_DAYS = 30;

function majorOf(version: string): number {
  const match = /^(\d+)\./.exec(version.trim());
  return match ? Number(match[1]) : 0;
}
