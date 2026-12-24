import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ENGINE_SOURCE_TYPES,
  isEngineSourceType,
} from '@workspace/schemas/engine-sources';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { ActorContextService } from '../identity/actor-context.service';
import {
  AuditTrailService,
  channelOfRef,
} from '../identity/audit-trail.service';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { PrismaService } from '../prisma.service';
import {
  sparkConnectionRefusal,
  type SparkConfig,
} from '../utils/spark-connection';
import { WorkflowRefused } from './workflow-identity.service';

export interface WorkflowEngine {
  id: string;
  name: string;
  type: (typeof ENGINE_SOURCE_TYPES)[number];
  address: string;
}

/** What the job needs to open a Spark session (apps/cli/src/workflow/spark.py). */
export interface SparkConnection {
  address: string;
  version: string;
  token: string | null;
  useTls: boolean;
  caCertificate: string | null;
  databricksClusterId: string | null;
}

/**
 * Where workflows can run besides here: sources that run code
 * (docs/prd/WF-workflows.md §5b). Whoever may query such a source may run
 * workflows on it. The code can read the source's sign-in, so this is asked
 * again on every run, with the owner's rights as they are then.
 */
@Injectable()
export class WorkflowEnginesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: QueryCatalogService,
    private readonly crypto: MaskedConfigCryptoService,
    private readonly actors: ActorContextService,
    private readonly audit: AuditTrailService,
  ) {}

  /** The ones the person asking may use. */
  async usable(): Promise<WorkflowEngine[]> {
    const sources = await this.prisma.source.findMany({
      where: { type: { in: [...ENGINE_SOURCE_TYPES] } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, type: true, config: true },
    });
    if (!sources.length) return [];
    const scope = await this.catalog.scope();
    return sources
      .filter(({ id }) => scope.all || scope.sourceIds.has(id))
      .map(toEngine);
  }

  /** One by id, whoever asks: its name says where somebody's workflow runs. */
  async find(id: string | null): Promise<WorkflowEngine | null> {
    if (!id) return null;
    const source = await this.prisma.source.findUnique({
      where: { id },
      select: { id: true, name: true, type: true, config: true },
    });
    return source && isEngineSourceType(source.type) ? toEngine(source) : null;
  }

  async isUsable(id: string): Promise<boolean> {
    return (await this.usable()).some((engine) => engine.id === id);
  }

  async assertUsable(id: string): Promise<void> {
    if (!(await this.isUsable(id))) {
      throw new BadRequestException(
        'You cannot run workflows on this source: it is gone, does not run code, or you have no query access to it.',
      );
    }
  }

  /**
   * Its sign-in, for a run, and the entry in the activity that it was given
   * out. Call it as the workflow's owner.
   */
  async connection(
    id: string,
    workflow: { id: string; name: string },
  ): Promise<SparkConnection> {
    const source = await this.prisma.source.findUnique({ where: { id } });
    if (!source || !isEngineSourceType(source.type)) {
      throw new WorkflowRefused(
        'The Spark source this workflow runs on is gone. Choose another place under "Runs on".',
      );
    }
    if (!(await this.isUsable(id))) {
      throw new WorkflowRefused(
        `The workflow’s owner has no query access to "${source.name}", which it runs on.`,
      );
    }
    const config = this.crypto.decryptMaskedConfig(
      source.config as Record<string, unknown>,
    ) as SparkConfig;
    const connection = config.optional?.connection ?? {};
    // Before the sign-in is written down as given out, and before a job has
    // it. Sources saved before this was checked on saving still come here.
    const refusal = sparkConnectionRefusal(config);
    if (refusal) throw new WorkflowRefused(`"${source.name}": ${refusal}`);
    const actor = this.actors.current();
    await this.audit.record({
      actor,
      channel: channelOfRef(actor.ref),
      capability: 'workflow.manage',
      operation: 'sources.run-workflow',
      entityType: 'sources',
      entityId: id,
      entityName: source.name,
      resources: [`source:${id}`, `workflow:${workflow.id}`],
      fields: [],
      changes: [{ field: 'workflow', to: workflow.name }],
    });
    return {
      address: config.required?.address ?? '',
      version: config.required?.spark_version ?? '',
      token: config.masked?.token || null,
      useTls: connection.use_tls ?? true,
      caCertificate: connection.ca_certificate || null,
      databricksClusterId: connection.databricks_cluster_id || null,
    };
  }
}

function toEngine(source: {
  id: string;
  name: string;
  type: string;
  config: unknown;
}): WorkflowEngine {
  const config = source.config as SparkConfig | null;
  return {
    id: source.id,
    name: source.name,
    type: source.type as WorkflowEngine['type'],
    address: config?.required?.address ?? '',
  };
}
