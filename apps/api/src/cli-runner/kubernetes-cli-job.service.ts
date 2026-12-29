import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import { gzipSync } from 'zlib';
import type {
  BatchV1Api,
  CoreV1Api,
  KubeConfig,
  V1Container,
  V1EnvVar,
  V1Job,
  V1Pod,
  V1PodList,
  V1ResourceRequirements,
} from '@kubernetes/client-node';
import { InstanceSettingsService } from '../instance-settings.service';
import {
  INTERNAL_API_KEY_HEADER,
  InternalApiKeyService,
} from '../internal-api-key.service';
import { MAX_ENV_VALUE_BYTES } from './sampling-cursor';
import { QUERY_COST_LIMITS } from './query-cost-limits';

type KubernetesModule = typeof import('@kubernetes/client-node');

type CliJobMode =
  'extract' | 'test' | 'evaluation' | 'notebook' | 'query' | 'workflow';
type JobCleanupPolicy = 'none' | 'failed' | 'always';

interface CliJobResult {
  exitCode: number;
  output: string;
  jobName: string;
  namespace: string;
  failureContext?: string;
}

type CliJobLogHandler = (chunk: string) => Promise<void> | void;
type CliJobCreatedHandler = (job: JobRef) => Promise<void> | void;

interface JobRef {
  jobName: string;
  namespace: string;
}

/** One uploaded file an init container should place where a notebook can read it. */
export interface NotebookInputFile {
  /** Absolute API URL streaming the file's bytes. */
  url: string;
  /** The name the notebook knows it by, and the name it lands under. */
  name: string;
}

const EVALUATION_INPUT_MOUNT_PATH = '/evaluation-input';

/** Where a notebook execution's uploaded files land; read by notebook/cli.py. */
const NOTEBOOK_FILES_MOUNT_PATH = '/notebook-files';

/**
 * Room to upload the rows once the query is done: only a workflow's read
 * delivers a file, of up to 5 GB (data-query/query-run.service.ts).
 */
export function uploadSeconds(request: Record<string, unknown>): number {
  return request.delivery === 'file' ? 300 : 0;
}

@Injectable()
export class KubernetesCliJobService {
  private readonly logger = new Logger(KubernetesCliJobService.name);
  private readonly namespace =
    process.env.K8S_JOBS_NAMESPACE ||
    process.env.POD_NAMESPACE ||
    process.env.KUBERNETES_NAMESPACE ||
    'default';
  private readonly enabled = this.resolveEnabled();
  private readonly cleanupPolicy = this.resolveCleanupPolicy();
  private k8sModule: KubernetesModule | null = null;
  private kc: KubeConfig | null = null;
  private batchApi: BatchV1Api | null = null;
  private coreApi: CoreV1Api | null = null;
  private readonly runningJobsByRunnerId = new Map<string, JobRef>();
  private cachedTemplate: V1Job | null = null;
  private loggedEventsWarning = false;

  constructor(
    private readonly instanceSettings: InstanceSettingsService,
    private readonly internalApiKey: InternalApiKeyService,
  ) {}

  isEnabled(): boolean {
    return this.enabled;
  }

  async runExtractJob(
    runnerId: string,
    sourceId: string,
    recipe: Record<string, unknown>,
    outputRestUrl: string,
    hasSuccessfulRuns?: boolean,
    onLogChunk?: CliJobLogHandler,
    onJobCreated?: CliJobCreatedHandler,
    samplingCursorB64?: string,
    samplingEnv?: Record<string, string>,
  ): Promise<CliJobResult> {
    return this.runJob({
      runnerId,
      sourceId,
      recipe,
      mode: 'extract',
      outputRestUrl,
      hasSuccessfulRuns,
      samplingCursorB64,
      samplingEnv,
      onLogChunk,
      onJobCreated,
    });
  }

  async runTestJob(
    sourceId: string,
    recipe: Record<string, unknown>,
    outputRestUrl: string,
    options?: {
      trackingKey?: string;
      onLogChunk?: CliJobLogHandler;
      onJobCreated?: CliJobCreatedHandler;
      onStatusUpdate?: (line: string) => Promise<void> | void;
    },
  ): Promise<CliJobResult> {
    return this.runJob({
      sourceId,
      recipe,
      mode: 'test',
      outputRestUrl,
      jobTrackingKey: options?.trackingKey,
      onLogChunk: options?.onLogChunk,
      onJobCreated: options?.onJobCreated,
      onStatusUpdate: options?.onStatusUpdate,
      pollIntervalMs: 1000,
    });
  }

  /** Cancel a running connection test by deleting its Job (works across replicas when persistedRef is supplied). */
  async cancelTestJob(
    trackingKey: string,
    persistedRef?: Partial<JobRef>,
  ): Promise<boolean> {
    const tracked = this.runningJobsByRunnerId.get(trackingKey);
    if (!tracked && !persistedRef?.jobName) {
      return false;
    }
    await this.stopTrackedJob(trackingKey, persistedRef);
    return true;
  }

  /**
   * Run one notebook execution as a short-lived Job.
   *
   * Unlike an extract job this one is given neither CLASSIFYRE_INTERNAL_KEY nor
   * HF_TOKEN: a notebook execution only runs cells and prints a result, so
   * there is nothing for it to authenticate to. See buildContainerEnv.
   */
  async runNotebookJob(
    sourceId: string,
    request: Record<string, unknown>,
    onJobCreated?: CliJobCreatedHandler,
    files: NotebookInputFile[] = [],
    outputRestUrl?: string,
  ): Promise<CliJobResult> {
    // request is an untyped JSON payload; only take executionId when it really
    // is a string, or the Job tracking key becomes "[object Object]".
    const rawExecutionId = request.executionId;
    const executionId =
      typeof rawExecutionId === 'string' ? rawExecutionId : undefined;
    return this.runJob({
      sourceId,
      mode: 'notebook',
      notebookRequestB64: Buffer.from(JSON.stringify(request), 'utf8').toString(
        'base64',
      ),
      jobTrackingKey: executionId,
      onJobCreated,
      // preview_detect on an upload-backed source (SANDBOX) lists its assets
      // over the API: without the callback base the CLI falls back to
      // localhost:8000 and the preview fails to connect.
      outputRestUrl,
      // The notebook itself cannot fetch these: it holds no callback key and no
      // API URL. An init container puts them on a volume before the cells run.
      notebookFilesB64: files.length
        ? Buffer.from(JSON.stringify(files), 'utf8').toString('base64')
        : undefined,
    });
  }

  private encodeGzippedPayload(
    payload: Record<string, unknown>,
    oversizeMessage: (bytes: number) => string,
  ): string {
    const encoded = gzipSync(
      Buffer.from(JSON.stringify(payload), 'utf8'),
    ).toString('base64');
    if (encoded.length > MAX_ENV_VALUE_BYTES) {
      throw new Error(oversizeMessage(encoded.length));
    }
    return encoded;
  }

  /** Cancel a running notebook execution by deleting its Job (works across pods when persistedRef is given). */
  async cancelNotebookJob(
    executionId: string,
    persistedRef?: { jobName?: string | null; namespace?: string | null },
  ): Promise<boolean> {
    return this.cancelTrackedJob(executionId, persistedRef);
  }

  /**
   * Run one SQL query as a short-lived Job (docs/prd/DQ-data-query.md).
   *
   * The request carries the decrypted recipes of the sources the query may
   * read, gzipped like an extract's recipe. Like a notebook the job gets
   * neither CLASSIFYRE_INTERNAL_KEY nor HF_TOKEN: it posts its result with
   * the run's own token and calls nothing else. It runs at the interactive
   * priority, so a person waiting in the browser is not queued behind scans.
   */
  async runQueryJob(
    runId: string,
    request: Record<string, unknown>,
    timeoutSeconds: number,
    onJobCreated?: CliJobCreatedHandler,
  ): Promise<CliJobResult> {
    const encoded = this.encodeGzippedPayload(
      request,
      (bytes) =>
        `The query request is ${bytes} bytes compressed, over the ` +
        `${MAX_ENV_VALUE_BYTES}-byte limit for one environment variable. ` +
        'Query fewer sources at once.',
    );
    return this.runJob({
      sourceId: runId,
      mode: 'query',
      queryRequestB64: encoded,
      queryTimeoutSeconds: timeoutSeconds + uploadSeconds(request),
      jobTrackingKey: runId,
      onJobCreated,
    });
  }

  /**
   * One execution of a workflow (docs/prd/WF-workflows.md §5). Like a
   * notebook it holds neither CLASSIFYRE_INTERNAL_KEY nor HF_TOKEN: the
   * request carries the run's own token. Never retried by Kubernetes, since
   * the code may have acted outside Classifyre before it failed.
   */
  async runWorkflowJob(
    runId: string,
    request: Record<string, unknown>,
    timeoutSeconds: number,
    onJobCreated?: CliJobCreatedHandler,
  ): Promise<CliJobResult> {
    const encoded = this.encodeGzippedPayload(
      request,
      (bytes) =>
        `The workflow is ${bytes} bytes compressed, over the ` +
        `${MAX_ENV_VALUE_BYTES}-byte limit. Shorten its code.`,
    );
    return this.runJob({
      sourceId: runId,
      mode: 'workflow',
      workflowRequestB64: encoded,
      workflowTimeoutSeconds: timeoutSeconds,
      jobTrackingKey: runId,
      onJobCreated,
    });
  }

  /** Cancel a running query by deleting its Job (works across pods when persistedRef is given). */
  async cancelQueryJob(
    runId: string,
    persistedRef?: { jobName?: string | null; namespace?: string | null },
  ): Promise<boolean> {
    return this.cancelTrackedJob(runId, persistedRef);
  }

  private async cancelTrackedJob(
    trackingKey: string,
    persistedRef?: { jobName?: string | null; namespace?: string | null },
  ): Promise<boolean> {
    const ref =
      this.runningJobsByRunnerId.get(trackingKey) ??
      (persistedRef?.jobName
        ? {
            jobName: persistedRef.jobName,
            namespace: persistedRef.namespace || this.namespace,
          }
        : undefined);
    if (!ref) return false;
    await this.deleteJobBestEffort(ref.namespace, ref.jobName);
    return true;
  }

  async runFileEvaluationJob(params: {
    evaluationId: string;
    inputUrl?: string;
    fileExtension?: string;
    inputs?: Array<{
      url: string;
      fileExtension: string;
      /** Only for API-generated in-cluster URLs, never user-supplied URLs. */
      allowPrivate?: boolean;
    }>;
    detectors: unknown[];
  }): Promise<CliJobResult> {
    if (!params.inputUrl && !params.inputs?.length) {
      throw new Error('File evaluation requires inputUrl or inputs');
    }
    return this.runJob({
      sourceId: params.evaluationId,
      mode: 'evaluation',
      evaluationInputUrl: params.inputUrl,
      evaluationFileExt: params.fileExtension,
      evaluationInputsB64: params.inputs?.length
        ? Buffer.from(JSON.stringify(params.inputs), 'utf8').toString('base64')
        : undefined,
      evaluationDetectorsB64: Buffer.from(
        JSON.stringify(params.detectors),
        'utf8',
      ).toString('base64'),
      jobTrackingKey: params.evaluationId,
    });
  }

  async stopRunnerJob(
    runnerId: string,
    persistedRef?: Partial<JobRef>,
  ): Promise<void> {
    await this.stopTrackedJob(runnerId, persistedRef);
  }

  private async stopTrackedJob(
    jobTrackingKey: string,
    persistedRef?: Partial<JobRef>,
  ): Promise<void> {
    await this.ensureKubernetesClients();
    if (!this.batchApi) {
      return;
    }

    const trackedJob = this.runningJobsByRunnerId.get(jobTrackingKey);
    const jobRef =
      trackedJob ||
      (persistedRef?.jobName
        ? {
            jobName: persistedRef.jobName,
            namespace: persistedRef.namespace || this.namespace,
          }
        : undefined);
    if (!jobRef) {
      return;
    }

    this.runningJobsByRunnerId.delete(jobTrackingKey);
    try {
      await (this.batchApi as any).deleteNamespacedJob({
        name: jobRef.jobName,
        namespace: jobRef.namespace,
        propagationPolicy: 'Background',
      });
    } catch (error: any) {
      if (this.isNotFound(error)) {
        this.logger.warn(
          `CLI Job ${jobRef.namespace}/${jobRef.jobName} not found - may have been stopped manually or already removed`,
        );
        return;
      }
      if (this.isCannotParseContentError(error)) {
        this.logger.warn(
          `deleteNamespacedJob(${jobRef.namespace}/${jobRef.jobName}) response had no Content-Type; treating as deleted.`,
        );
        return;
      }
      throw error;
    }
  }

  async isJobActive(
    jobName: string,
    namespace = this.namespace,
  ): Promise<boolean> {
    await this.ensureKubernetesClients();
    if (!this.batchApi) {
      return false;
    }

    try {
      const response = await (this.batchApi as any).readNamespacedJob({
        namespace,
        name: jobName,
      });
      const job = this.unwrapBody<V1Job>(response);
      const status = job.status;

      if ((status?.succeeded || 0) > 0 || (status?.failed || 0) > 0) {
        return false;
      }

      return true;
    } catch (error: any) {
      if (this.isNotFound(error)) {
        return false;
      }
      if (this.isCannotParseContentError(error)) {
        this.logger.warn(
          `readNamespacedJob(${namespace}/${jobName}) response had no Content-Type; assuming job is active.`,
        );
        return true;
      }
      throw error;
    }
  }

  private resolveEnabled(): boolean {
    const mode = (process.env.ENVIRONMENT || '').toLowerCase();
    const explicit =
      process.env.K8S_JOBS_ENABLED ||
      process.env.CLASSIFYRE_K8S_JOBS_ENABLED ||
      '';
    if (explicit) {
      return !['0', 'false', 'no'].includes(explicit.toLowerCase());
    }
    return mode === 'kubernetes';
  }

  private async runJob(params: {
    sourceId: string;
    mode: CliJobMode;
    runnerId?: string;
    recipe?: Record<string, unknown>;
    outputRestUrl?: string;
    hasSuccessfulRuns?: boolean;
    samplingCursorB64?: string;
    samplingEnv?: Record<string, string>;
    evaluationInputUrl?: string;
    evaluationFileExt?: string;
    evaluationInputsB64?: string;
    evaluationDetectorsB64?: string;
    notebookRequestB64?: string;
    notebookFilesB64?: string;
    queryRequestB64?: string;
    queryTimeoutSeconds?: number;
    workflowRequestB64?: string;
    workflowTimeoutSeconds?: number;
    jobTrackingKey?: string;
    onLogChunk?: CliJobLogHandler;
    onJobCreated?: CliJobCreatedHandler;
    onStatusUpdate?: (line: string) => Promise<void> | void;
    pollIntervalMs?: number;
  }): Promise<CliJobResult> {
    await this.ensureKubernetesClients();
    if (!this.batchApi) {
      throw new Error('Kubernetes client is not initialized');
    }

    const template = await this.loadTemplate();
    const job = await this.buildJobFromTemplate(template, params);
    const namespace = job.metadata?.namespace || this.namespace;
    const jobName = job.metadata?.name;

    if (!jobName) {
      throw new Error('CLI Job manifest is missing metadata.name');
    }

    const jobTrackingKey = params.jobTrackingKey || params.runnerId;
    if (jobTrackingKey) {
      this.runningJobsByRunnerId.set(jobTrackingKey, { jobName, namespace });
    }

    let cleanupReason: 'success' | 'failure' | 'error' = 'error';

    try {
      await this.createJob(namespace, job);
      await params.onJobCreated?.({ jobName, namespace });
      const completion = await this.waitForJobCompletion(
        namespace,
        jobName,
        params.onLogChunk,
        {
          onStatusUpdate: params.onStatusUpdate,
          pollIntervalMs: params.pollIntervalMs,
        },
      );
      const output = completion.output;

      if (completion.succeeded) {
        cleanupReason = 'success';
        return { exitCode: 0, output, jobName, namespace };
      }

      cleanupReason = 'failure';
      const exitCode = completion.exitCode ?? 1;
      // Surface the pod's failure context (e.g. "Termination reason: OOMKilled")
      // so callers can report a meaningful error instead of empty output.
      const failureOutput = [output, completion.failureContext]
        .filter((s): s is string => Boolean(s && s.trim()))
        .join('\n\n');
      return { exitCode, output: failureOutput, jobName, namespace };
    } finally {
      if (jobTrackingKey) {
        this.runningJobsByRunnerId.delete(jobTrackingKey);
      }

      if (this.shouldCleanupJob(cleanupReason)) {
        await this.deleteJobBestEffort(namespace, jobName);
      }
    }
  }

  private async createJob(namespace: string, job: V1Job): Promise<void> {
    if (!this.batchApi) {
      throw new Error('Kubernetes batch API is not initialized');
    }

    try {
      await (this.batchApi as any).createNamespacedJob({
        namespace,
        body: job,
      });
    } catch (error: any) {
      if (this.isAlreadyExists(error)) {
        this.logger.warn(
          `CLI Job ${job.metadata?.name} already exists in namespace ${namespace}, continuing with existing job.`,
        );
        return;
      }

      // @kubernetes/client-node v1.x ObjectSerializer.parse throws
      // "Cannot parse content. No Content-Type defined." when the k8s API
      // returns a successful 2xx response without a Content-Type header
      // (observed with some k3s versions). The job was created — verify and
      // continue rather than surfacing a misleading parse error.
      if (
        typeof error?.message === 'string' &&
        error.message.includes('Cannot parse content')
      ) {
        const jobName = job.metadata?.name;
        const exists = jobName
          ? await this.isJobActive(jobName, namespace)
          : false;
        if (exists || jobName) {
          this.logger.warn(
            `CLI Job ${jobName} create response had no Content-Type header; ` +
              `treating as created (job active: ${exists}).`,
          );
          return;
        }
      }

      throw error;
    }
  }

  private async loadTemplate(): Promise<V1Job> {
    if (this.cachedTemplate) {
      return this.cachedTemplate;
    }

    const templatePath = process.env.K8S_CLI_JOB_TEMPLATE_PATH;
    if (!templatePath) {
      this.cachedTemplate = this.defaultTemplate();
      return this.cachedTemplate;
    }

    const raw = await fs.readFile(templatePath, 'utf8');
    const parsed = JSON.parse(raw) as V1Job;
    this.cachedTemplate = parsed;
    return parsed;
  }

  private defaultTemplate(): V1Job {
    const image = process.env.CLI_JOB_IMAGE || process.env.CLI_IMAGE;
    if (!image) {
      throw new Error(
        'Kubernetes CLI jobs require CLI_JOB_IMAGE (or CLI_IMAGE) when no job template path is provided.',
      );
    }

    const memoryLimit = process.env.K8S_CLI_JOB_MEMORY_LIMIT;
    const cpuLimit = process.env.K8S_CLI_JOB_CPU_LIMIT;
    const resources =
      memoryLimit || cpuLimit
        ? {
            limits: {
              ...(memoryLimit ? { memory: memoryLimit } : {}),
              ...(cpuLimit ? { cpu: cpuLimit } : {}),
            },
          }
        : undefined;

    return {
      apiVersion: 'batch/v1',
      kind: 'Job',
      spec: {
        backoffLimit: this.intEnv('K8S_CLI_JOB_BACKOFF_LIMIT', 1),
        ttlSecondsAfterFinished: this.intEnv('K8S_CLI_JOB_TTL_SECONDS', 1800),
        activeDeadlineSeconds: this.intEnv(
          'K8S_CLI_JOB_ACTIVE_DEADLINE_SECONDS',
          3600,
        ),
        template: {
          spec: {
            restartPolicy: 'Never',
            serviceAccountName:
              process.env.K8S_CLI_JOB_SERVICE_ACCOUNT || undefined,
            containers: [
              {
                name: 'cli',
                image,
                imagePullPolicy:
                  process.env.CLI_JOB_IMAGE_PULL_POLICY || 'IfNotPresent',
                ...(resources ? { resources } : {}),
              },
            ],
          },
        },
      },
    };
  }

  private async buildJobFromTemplate(
    template: V1Job,
    params: {
      sourceId: string;
      mode: CliJobMode;
      runnerId?: string;
      recipe?: Record<string, unknown>;
      outputRestUrl?: string;
      hasSuccessfulRuns?: boolean;
      samplingCursorB64?: string;
      samplingEnv?: Record<string, string>;
      evaluationInputUrl?: string;
      evaluationFileExt?: string;
      evaluationInputsB64?: string;
      evaluationDetectorsB64?: string;
      notebookRequestB64?: string;
      notebookFilesB64?: string;
      queryRequestB64?: string;
      queryTimeoutSeconds?: number;
      workflowRequestB64?: string;
      workflowTimeoutSeconds?: number;
    },
  ): Promise<V1Job> {
    const job = JSON.parse(JSON.stringify(template)) as V1Job;
    const jobAny = job as any;
    const nameSuffix = crypto
      .randomBytes(3)
      .toString('hex')
      .slice(0, 6)
      .toLowerCase();
    const runnerToken = (params.runnerId || params.sourceId).replace(
      /[^a-z0-9-]/gi,
      '',
    );
    const baseName =
      `classifyre-${params.mode}-${runnerToken.slice(0, 24)}-${nameSuffix}`.toLowerCase();
    const jobName = baseName.slice(0, 63).replace(/-+$/g, '');

    jobAny.apiVersion = 'batch/v1';
    jobAny.kind = 'Job';
    jobAny.metadata = jobAny.metadata || {};
    jobAny.metadata.name = jobName;
    jobAny.metadata.namespace = this.namespace;
    jobAny.metadata.labels = {
      ...(jobAny.metadata.labels || {}),
      'app.kubernetes.io/managed-by': 'classifyre-api',
      'app.kubernetes.io/component': 'cli-job',
      'classifyre.source-id': params.sourceId,
      ...(params.runnerId ? { 'classifyre.runner-id': params.runnerId } : {}),
    };

    jobAny.spec = jobAny.spec || {};
    jobAny.spec.template = jobAny.spec.template || {};
    jobAny.spec.template.metadata = jobAny.spec.template.metadata || {};
    jobAny.spec.template.metadata.labels = {
      ...(jobAny.spec.template.metadata.labels || {}),
      ...(jobAny.metadata.labels || {}),
    };
    jobAny.spec.template.spec = jobAny.spec.template.spec || {};
    jobAny.spec.template.spec.restartPolicy =
      jobAny.spec.template.spec.restartPolicy || 'Never';
    if (jobAny.spec.template.spec.priorityClassName === '') {
      delete jobAny.spec.template.spec.priorityClassName;
    }

    const container =
      jobAny.spec.template.spec.containers?.[0] ||
      ({
        name: 'cli',
      } as V1Container);
    if (!jobAny.spec.template.spec.containers?.length) {
      jobAny.spec.template.spec.containers = [container];
    }

    const envMap = new Map<string, V1EnvVar>();
    for (const env of container.env || []) {
      if (env?.name) {
        envMap.set(env.name, env);
      }
    }

    if (params.recipe) {
      // The recipe carries the connector's whole notebook. Linux caps a SINGLE
      // environment variable at MAX_ARG_STRLEN (128 KiB), and exceeding it does
      // not fail at job creation — the pod starts and dies with
      // `exec /bin/sh: argument list too long`, which names neither the
      // variable nor the notebook. A 76 KB notebook, pretty-printed and
      // base64-encoded, already sat at ~103 KB; one more shared cell crossed
      // the line and made the source simply unrunnable.
      //
      // Gzip first (JSON + Python compresses ~4x), and drop the pretty-printing
      // that only ever inflated a machine-read file.
      const recipeJson = JSON.stringify(params.recipe);
      const recipeB64 = gzipSync(Buffer.from(recipeJson, 'utf8')).toString(
        'base64',
      );
      if (recipeB64.length > MAX_ENV_VALUE_BYTES) {
        throw new Error(
          `Recipe for source ${params.sourceId} is ${recipeB64.length} bytes ` +
            `compressed, over the ${MAX_ENV_VALUE_BYTES}-byte limit for one ` +
            'environment variable. The notebook is too large to hand to a CLI ' +
            'job this way; split it or move bulk data into a notebook file. ' +
            'When an augmentation notebook is attached, its cells count ' +
            'toward the same budget as the connector notebook.',
        );
      }
      envMap.set('RECIPE_GZ_B64', { name: 'RECIPE_GZ_B64', value: recipeB64 });
    }
    envMap.set('SOURCE_ID', { name: 'SOURCE_ID', value: params.sourceId });

    if (params.runnerId) {
      envMap.set('RUNNER_ID', { name: 'RUNNER_ID', value: params.runnerId });
    }
    if (params.outputRestUrl) {
      envMap.set('CLASSIFYRE_OUTPUT_REST_URL', {
        name: 'CLASSIFYRE_OUTPUT_REST_URL',
        value: params.outputRestUrl,
      });
    }
    if (typeof params.hasSuccessfulRuns === 'boolean') {
      envMap.set('CLASSIFYRE_SOURCE_HAS_SUCCESSFUL_RUN', {
        name: 'CLASSIFYRE_SOURCE_HAS_SUCCESSFUL_RUN',
        value: params.hasSuccessfulRuns ? '1' : '0',
      });
    }
    if (params.samplingCursorB64) {
      // The cursor the prior run saved (gzip + base64 JSON), already checked
      // against MAX_ENV_VALUE_BYTES by encodeSamplingCursor().
      envMap.set('CLASSIFYRE_SAMPLING_CURSOR', {
        name: 'CLASSIFYRE_SAMPLING_CURSOR',
        value: params.samplingCursorB64,
      });
    }
    // Which settings the run is under, and whether they changed (see
    // CliRunnerService.resolveSamplingState).
    for (const [name, value] of Object.entries(params.samplingEnv ?? {})) {
      envMap.set(name, { name, value });
    }
    if (params.evaluationInputUrl) {
      envMap.set('EVALUATION_INPUT_URL', {
        name: 'EVALUATION_INPUT_URL',
        value: params.evaluationInputUrl,
      });
    }
    if (params.evaluationFileExt !== undefined) {
      envMap.set('EVALUATION_FILE_EXT', {
        name: 'EVALUATION_FILE_EXT',
        value: params.evaluationFileExt,
      });
    }
    if (params.evaluationInputsB64) {
      envMap.set('EVALUATION_INPUTS_B64', {
        name: 'EVALUATION_INPUTS_B64',
        value: params.evaluationInputsB64,
      });
    }
    if (params.evaluationDetectorsB64) {
      envMap.set('EVALUATION_DETECTORS_B64', {
        name: 'EVALUATION_DETECTORS_B64',
        value: params.evaluationDetectorsB64,
      });
    }
    if (params.notebookRequestB64) {
      envMap.set('NOTEBOOK_REQUEST_B64', {
        name: 'NOTEBOOK_REQUEST_B64',
        value: params.notebookRequestB64,
      });
    }
    if (params.queryRequestB64) {
      envMap.set('QUERY_REQUEST_GZ_B64', {
        name: 'QUERY_REQUEST_GZ_B64',
        value: params.queryRequestB64,
      });
    }
    if (params.workflowRequestB64) {
      envMap.set('WORKFLOW_REQUEST_GZ_B64', {
        name: 'WORKFLOW_REQUEST_GZ_B64',
        value: params.workflowRequestB64,
      });
    }
    if (params.notebookFilesB64) {
      envMap.set('NOTEBOOK_FILES_B64', {
        name: 'NOTEBOOK_FILES_B64',
        value: params.notebookFilesB64,
      });
      // Where the CLI looks for them. Read by notebook/cli.py, which turns the
      // directory into ctx.files.
      envMap.set('CLASSIFYRE_NOTEBOOK_FILES_DIR', {
        name: 'CLASSIFYRE_NOTEBOOK_FILES_DIR',
        value: NOTEBOOK_FILES_MOUNT_PATH,
      });
    }

    const workDir = process.env.K8S_CLI_JOB_WORKDIR || '/app/apps/cli';
    envMap.set('CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS', {
      name: 'CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS',
      value: process.env.CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS || '1',
    });

    if (process.env.UV_CACHE_DIR) {
      this.setEnvValue(envMap, 'UV_CACHE_DIR', process.env.UV_CACHE_DIR);
    }

    // A notebook execution runs cells and prints a JSON result. It calls no
    // API endpoint and downloads no model, so it is given neither the callback
    // key nor the Hugging Face token -- the code it runs was written by a user,
    // and a credential it has no use for is a credential worth withholding.
    // A query job is in the same position: it posts its result with the
    // run's own token and needs no other credential.
    const isNotebook =
      params.mode === 'notebook' ||
      params.mode === 'query' ||
      params.mode === 'workflow';

    // Proves to the API that the callbacks this job makes (asset ingest,
    // runner status, graph edges) come from a job the API itself launched.
    // Injected here rather than in the Helm job template so every launch path
    // — chart, all-in-one image, local dev — carries the same key the API validates.
    const internalKey = this.internalApiKey.value;
    if (internalKey && !isNotebook) {
      this.setEnvValue(envMap, 'CLASSIFYRE_INTERNAL_KEY', internalKey);
    }
    if (isNotebook) {
      envMap.delete('CLASSIFYRE_INTERNAL_KEY');
      envMap.delete('HF_TOKEN');
    }

    // If the job template does NOT carry an instance-level HF_TOKEN (provided via
    // the Helm chart's huggingFace.existingSecret), inject the user-configured
    // token from the database (encrypted at rest, decrypted here).
    if (!isNotebook && !envMap.has('HF_TOKEN')) {
      const userToken = await this.instanceSettings.getUserHfToken();
      if (userToken) {
        this.setEnvValue(envMap, 'HF_TOKEN', userToken);
      }
    }

    container.env = Array.from(envMap.values());
    container.command = ['/bin/sh', '-lc'];
    container.args = [this.buildJobCommand(params.mode, workDir)];

    if (params.mode === 'evaluation') {
      this.attachEvaluationInputVolume(jobAny, container, envMap);
    }
    if (params.notebookFilesB64) {
      this.attachNotebookFilesVolume(jobAny, container, envMap);
    }

    // A connection test or notebook execution answers in seconds and holds no
    // corpus, but both are built from the extract template: a 3-second test
    // waited 6.5 minutes Pending for a 7 GiB slot behind a running scan
    // (GENESIS field report P2), and a notebook inherits the same 7 GiB until
    // given its own profile. Both get the small profile, request == limit so
    // the scheduler can place them next to an extract. Recipe `resources`
    // below can still raise it for one source.
    if (
      params.mode === 'test' ||
      params.mode === 'notebook' ||
      params.mode === 'query'
    ) {
      const memory =
        process.env.K8S_CLI_TEST_JOB_MEMORY ||
        process.env.K8S_CLI_QUICK_JOB_MEMORY ||
        '2Gi';
      const cpu =
        process.env.K8S_CLI_TEST_JOB_CPU ||
        process.env.K8S_CLI_QUICK_JOB_CPU ||
        '1';
      const cpuRequest =
        process.env.K8S_CLI_TEST_JOB_CPU_REQUEST ||
        process.env.K8S_CLI_QUICK_JOB_CPU_REQUEST ||
        '250m';
      container.resources = {
        requests: { memory, cpu: cpuRequest },
        limits: { memory, cpu },
      };
    }

    if (params.mode === 'workflow') {
      // The tables it reads are in its memory: more than a cell's worth. The
      // CLI stops at the time limit and says so; the deadline is only for a
      // job that no longer answers, and leaves room to start and install.
      jobAny.spec.activeDeadlineSeconds =
        (params.workflowTimeoutSeconds ?? 3600) + 900;
      jobAny.spec.backoffLimit = 0;
      const memory = process.env.K8S_CLI_WORKFLOW_JOB_MEMORY || '4Gi';
      container.resources = {
        requests: {
          memory,
          cpu: process.env.K8S_CLI_WORKFLOW_JOB_CPU_REQUEST || '250m',
        },
        limits: { memory, cpu: process.env.K8S_CLI_WORKFLOW_JOB_CPU || '2' },
      };
      this.setDisk(
        container.resources,
        process.env.K8S_CLI_WORKFLOW_JOB_DISK_REQUEST,
        process.env.K8S_CLI_WORKFLOW_JOB_DISK,
      );
    }

    if (params.mode === 'query') {
      // A query is someone waiting: its own deadline plus room to start, and
      // the interactive priority class when the chart made one.
      const deadline = Math.max(30, (params.queryTimeoutSeconds ?? 120) + 60);
      jobAny.spec.activeDeadlineSeconds = deadline;
      jobAny.spec.backoffLimit = 0;
      const priority = process.env.K8S_CLI_QUERY_JOB_PRIORITY_CLASS;
      if (priority) {
        jobAny.spec.template.spec.priorityClassName = priority;
      }
      const memory = process.env.K8S_CLI_QUERY_JOB_MEMORY;
      const cpu = process.env.K8S_CLI_QUERY_JOB_CPU;
      container.resources = container.resources || {};
      if (memory) {
        container.resources.requests = {
          ...(container.resources.requests || {}),
          memory,
        };
        container.resources.limits = {
          ...(container.resources.limits || {}),
          memory,
        };
      }
      if (cpu) {
        container.resources.limits = {
          ...(container.resources.limits || {}),
          cpu,
        };
      }
      this.setDisk(
        container.resources,
        process.env.K8S_CLI_QUERY_JOB_DISK_REQUEST,
        process.env.K8S_CLI_QUERY_JOB_DISK,
      );
      // DuckDB sizes itself from the node, not the pod: told nothing it plans
      // for the node's memory and cores and the pod is OOM-killed on a large
      // sort or join. Give it the pod's budget, with headroom for Python and
      // Arrow, so it spills to disk instead (docs/prd/DQ-data-query.md §5.3).
      const limits = (container.resources.limits ?? {}) as Record<
        string,
        string
      >;
      const duckMemory = queryEngineMemory(limits.memory);
      const duckThreads = queryEngineThreads(limits.cpu);
      if (duckMemory) {
        this.setEnvValue(envMap, 'CLASSIFYRE_QUERY_MEMORY_LIMIT', duckMemory);
      }
      if (duckThreads) {
        this.setEnvValue(
          envMap,
          'CLASSIFYRE_QUERY_THREADS',
          String(duckThreads),
        );
      }
      // The folders a local source may lie in (the chart's localFolders):
      // set, even empty, it is the CLI's allowlist (session.check_local_root).
      const localRoots = process.env.K8S_CLI_QUERY_LOCAL_ROOTS;
      if (localRoots !== undefined) {
        // Directly: setEnvValue skips an empty value, and empty here means
        // "no folder mounted, so none may be read", not "no allowlist".
        envMap.set('CLASSIFYRE_QUERY_LOCAL_ROOTS', {
          name: 'CLASSIFYRE_QUERY_LOCAL_ROOTS',
          value: localRoots,
        });
      }
      const spill = process.env.K8S_CLI_QUERY_JOB_MAX_SPILL;
      if (spill) {
        this.setEnvValue(envMap, 'CLASSIFYRE_QUERY_MAX_SPILL', spill);
      }
      // As in the query worker: a busy worker must not lift a cost limit.
      for (const limit of QUERY_COST_LIMITS) {
        const bytes = process.env[limit];
        if (bytes) this.setEnvValue(envMap, limit, bytes);
      }
      container.env = Array.from(envMap.values());
    }

    // Apply per-source resource overrides from recipe
    const recipeResources = (params.recipe as any)?.resources;
    if (recipeResources && typeof recipeResources === 'object') {
      container.resources = container.resources || {};
      if (recipeResources.requests) {
        container.resources.requests = {
          ...(container.resources.requests || {}),
          ...recipeResources.requests,
        };
      }
      if (recipeResources.limits) {
        container.resources.limits = {
          ...(container.resources.limits || {}),
          ...recipeResources.limits,
        };
      }
      if (
        typeof recipeResources.timeout_seconds === 'number' &&
        recipeResources.timeout_seconds > 0
      ) {
        jobAny.spec.activeDeadlineSeconds = recipeResources.timeout_seconds;
      }
      const envOverrides: Array<{ name: string; value: string }> = [];
      if (
        typeof recipeResources.max_pool_workers === 'number' &&
        recipeResources.max_pool_workers > 0
      ) {
        envOverrides.push({
          name: 'CLASSIFYRE_MAX_POOL_WORKERS',
          value: String(recipeResources.max_pool_workers),
        });
      }
      if (
        typeof recipeResources.max_concurrent_assets === 'number' &&
        recipeResources.max_concurrent_assets > 0
      ) {
        envOverrides.push({
          name: 'CLASSIFYRE_MAX_CONCURRENT_ASSETS',
          value: String(recipeResources.max_concurrent_assets),
        });
      }
      for (const entry of envOverrides) {
        const existing = container.env || [];
        const idx = existing.findIndex((e: any) => e.name === entry.name);
        if (idx >= 0) existing[idx] = entry;
        else existing.push(entry);
        container.env = existing;
      }
    }

    this.stripServerGeneratedFields(jobAny);
    return job;
  }

  /**
   * Remove identity fields the Kubernetes API server owns/auto-generates on a
   * Job. If a configured job template (K8S_CLI_JOB_TEMPLATE_PATH) was captured
   * from a live Job — e.g. `kubectl get job -o json` — it carries the previous
   * job's `controller-uid`/`job-name` pod labels and an auto-generated
   * `spec.selector`. Reusing those on a new Job is rejected with HTTP 422
   * ("controller-uid must be <new-uid>" / "selector not auto-generated"). Strip
   * them so the API server regenerates a fresh, consistent identity.
   */
  private stripServerGeneratedFields(jobAny: any): void {
    delete jobAny.status;
    if (jobAny.metadata) {
      for (const key of [
        'uid',
        'resourceVersion',
        'generation',
        'creationTimestamp',
        'selfLink',
        'managedFields',
      ]) {
        delete jobAny.metadata[key];
      }
    }
    if (jobAny.spec) {
      delete jobAny.spec.selector;
      delete jobAny.spec.manualSelector;
    }
    const autoLabelKeys = [
      'controller-uid',
      'job-name',
      'batch.kubernetes.io/controller-uid',
      'batch.kubernetes.io/job-name',
    ];
    for (const labels of [
      jobAny.metadata?.labels,
      jobAny.spec?.template?.metadata?.labels,
    ]) {
      if (labels) {
        for (const key of autoLabelKeys) {
          delete labels[key];
        }
      }
    }
  }

  private buildJobCommand(mode: CliJobMode, workDir: string): string {
    // Notebook code runs as this same user and can read what it leaves behind:
    // the CLI deletes the request file once read, and replaces this shell
    // (`exec` below), whose environment would stay readable in /proc. The
    // request also leaves the environment (`unset`), or every process the CLI
    // starts would inherit it and show it there.
    // See apps/cli/src/utils/process_secrets.py.
    const prelude = ['set -eu', 'export CLASSIFYRE_CONSUME_REQUEST_FILE=1'];
    let command: string;

    if (mode === 'extract') {
      prelude.push(
        'printf "%s" "$RECIPE_GZ_B64" | base64 -d | gzip -dc > /tmp/recipe.json',
        'unset RECIPE_GZ_B64',
      );
      prelude.push('RUNNER_ID="${RUNNER_ID:-}"');
      prelude.push('SOURCE_ID="${SOURCE_ID:-}"');
      prelude.push(
        'OUTPUT_REST_URL="${CLASSIFYRE_OUTPUT_REST_URL:?API did not provide a namespaced callback URL}"',
      );
      prelude.push('OUTPUT_BATCH_SIZE="${CLASSIFYRE_OUTPUT_BATCH_SIZE:-20}"');
      command = [
        '"$PYTHON_BIN" -m src.main extract /tmp/recipe.json',
        '--output-type rest',
        '--output-rest-url "$OUTPUT_REST_URL"',
        '--output-batch-size "$OUTPUT_BATCH_SIZE"',
        '--source-id "$SOURCE_ID"',
        '--runner-id "$RUNNER_ID"',
        '--managed-runner',
      ].join(' ');
    } else if (mode === 'notebook') {
      prelude.push(
        'printf "%s" "$NOTEBOOK_REQUEST_B64" | base64 -d > /tmp/notebook-request.json',
        'unset NOTEBOOK_REQUEST_B64',
      );
      command = '"$PYTHON_BIN" -m src.main notebook /tmp/notebook-request.json';
    } else if (mode === 'query') {
      prelude.push(
        'printf "%s" "$QUERY_REQUEST_GZ_B64" | base64 -d | gzip -dc > /tmp/query-request.json',
        'unset QUERY_REQUEST_GZ_B64',
      );
      command = '"$PYTHON_BIN" -m src.main query /tmp/query-request.json';
    } else if (mode === 'workflow') {
      prelude.push(
        'printf "%s" "$WORKFLOW_REQUEST_GZ_B64" | base64 -d | gzip -dc > /tmp/workflow-request.json',
        'unset WORKFLOW_REQUEST_GZ_B64',
      );
      command = '"$PYTHON_BIN" -m src.main notebook /tmp/workflow-request.json';
    } else if (mode === 'test') {
      prelude.push(
        'printf "%s" "$RECIPE_GZ_B64" | base64 -d | gzip -dc > /tmp/recipe.json',
        'unset RECIPE_GZ_B64',
      );
      prelude.push(
        'export CLASSIFYRE_OUTPUT_REST_URL="${CLASSIFYRE_OUTPUT_REST_URL:?API did not provide a namespaced callback URL}"',
      );
      command = '"$PYTHON_BIN" -m src.main test /tmp/recipe.json';
    } else {
      // File evaluation: an init-container streams the ephemeral input from
      // the API into an emptyDir shared with the CLI container.
      prelude.push(
        'printf "%s" "$EVALUATION_DETECTORS_B64" | base64 -d > /tmp/evaluation-detectors.json',
        'unset EVALUATION_DETECTORS_B64',
      );
      prelude.push(
        'if [ -n "${EVALUATION_INPUTS_B64:-}" ]; then EVALUATION_PATH=/evaluation-input; else EVALUATION_PATH="/evaluation-input/input${EVALUATION_FILE_EXT:-}"; fi',
      );
      command =
        '"$PYTHON_BIN" -m src.main evaluate-file "$EVALUATION_PATH" --detectors-file /tmp/evaluation-detectors.json';
    }

    return [
      ...prelude,
      `cd ${workDir}`,
      'if [ -x ".venv/bin/python" ]; then PYTHON_BIN=".venv/bin/python"; else PYTHON_BIN="$(command -v python3 || command -v python)"; fi',
      `exec ${command}`,
    ].join('; ');
  }

  /**
   * Wire up the file-evaluation input transport: a per-job `emptyDir` volume that an
   * init-container populates by downloading the file from the API over the
   * cluster network. The volume (and the file) die with the job pod — no S3, no
   * oversized base64 env var, no shared persistent storage.
   */
  private attachEvaluationInputVolume(
    jobAny: any,
    container: V1Container,
    envMap: Map<string, V1EnvVar>,
  ): void {
    this.attachFetchedInputVolume(jobAny, container, {
      volumeName: 'evaluation-input',
      mountPath: EVALUATION_INPUT_MOUNT_PATH,
      initContainerName: 'evaluation-input-fetch',
      envKeys: [
        'EVALUATION_INPUT_URL',
        'EVALUATION_FILE_EXT',
        'EVALUATION_INPUTS_B64',
      ],
      envMap,
      fetchCommand: this.buildEvaluationFetchCommand(
        EVALUATION_INPUT_MOUNT_PATH,
      ),
    });
  }

  /**
   * The same transport for a notebook execution's uploaded files.
   *
   * A notebook execution is deliberately given neither the callback key nor an
   * API URL, so it cannot fetch its own source's files -- an init container,
   * which is not the thing running user code, does it instead and leaves them
   * on a volume that dies with the pod.
   */
  private attachNotebookFilesVolume(
    jobAny: any,
    container: V1Container,
    envMap: Map<string, V1EnvVar>,
  ): void {
    this.attachFetchedInputVolume(jobAny, container, {
      volumeName: 'notebook-files',
      mountPath: NOTEBOOK_FILES_MOUNT_PATH,
      initContainerName: 'notebook-files-fetch',
      envKeys: ['NOTEBOOK_FILES_B64'],
      envMap,
      fetchCommand: this.buildNotebookFilesFetchCommand(
        NOTEBOOK_FILES_MOUNT_PATH,
      ),
    });
  }

  private attachFetchedInputVolume(
    jobAny: any,
    container: V1Container,
    options: {
      volumeName: string;
      mountPath: string;
      initContainerName: string;
      envKeys: string[];
      envMap: Map<string, V1EnvVar>;
      fetchCommand: string;
    },
  ): void {
    const { volumeName, mountPath } = options;
    const podSpec = jobAny.spec.template.spec;

    podSpec.volumes = [
      ...(podSpec.volumes || []),
      { name: volumeName, emptyDir: {} },
    ];
    container.volumeMounts = [
      ...(container.volumeMounts || []),
      { name: volumeName, mountPath },
    ];

    const initContainer: V1Container = {
      name: options.initContainerName,
      image: container.image,
      imagePullPolicy: container.imagePullPolicy,
      ...(container.securityContext
        ? { securityContext: container.securityContext }
        : {}),
      env: [
        ...options.envKeys.map((name) => ({
          name,
          value: options.envMap.get(name)?.value || '',
        })),
        // Only this container gets the key: it runs our download script, never
        // the notebook. Without it the API answers 401 in a private workspace.
        ...(this.internalApiKey.value
          ? [
              {
                name: 'CLASSIFYRE_INTERNAL_KEY',
                value: this.internalApiKey.value,
              },
            ]
          : []),
      ],
      volumeMounts: [{ name: volumeName, mountPath }],
      command: ['/bin/sh', '-lc'],
      args: [options.fetchCommand],
    };

    podSpec.initContainers = [...(podSpec.initContainers || []), initContainer];
  }

  /**
   * The URL guards every init-container download shares.
   *
   * Kept in one place on purpose: this is the part that decides whether a URL
   * built from stored configuration is allowed to be fetched from inside the
   * cluster, and a second copy of it is a second place to get it wrong.
   */
  private safeFetchPrelude(label: string): string[] {
    return [
      'import base64,ipaddress,json,os,socket,sys,time,urllib.parse,urllib.request',
      'def safe(raw,allow_private=False):',
      '    parsed=urllib.parse.urlparse(raw)',
      "    if parsed.scheme == 'data': return",
      `    if parsed.scheme not in ('http','https') or parsed.username or parsed.password: raise ValueError('unsafe ${label} URL')`,
      '    for info in socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM):',
      '        ip=ipaddress.ip_address(info[4][0])',
      `        if not allow_private and not ip.is_global: raise ValueError('${label} URL resolves to a non-public address')`,
      'class SafeRedirect(urllib.request.HTTPRedirectHandler):',
      '    def redirect_request(self,req,fp,code,msg,headers,newurl):',
      '        safe(newurl,self.allow_private); return super().redirect_request(req,fp,code,msg,headers,newurl)',
      // Private addresses are allowed only for URLs the API built to itself, so
      // only those get the key. Unredirected: it never follows to another host.
      'def request(src,allow_private):',
      '    req=urllib.request.Request(src)',
      "    key=os.environ.get('CLASSIFYRE_INTERNAL_KEY','')",
      `    if key and allow_private: req.add_unredirected_header('${INTERNAL_API_KEY_HEADER}',key)`,
      '    return req',
    ];
  }

  /**
   * Download a notebook execution's uploaded files, keeping their own names.
   *
   * The name matters here in a way it does not for file evaluation: a notebook
   * reaches for `ctx.file("dump.csv")`, so a positional `input-000` would make
   * the authoring run disagree with the scan.
   */
  private buildNotebookFilesFetchCommand(mountPath: string): string {
    const py = [
      ...this.safeFetchPrelude('notebook file'),
      "files=json.loads(base64.b64decode(os.environ.get('NOTEBOOK_FILES_B64','') or 'W10='))",
      'for item in files:',
      '    src=item["url"]; name=os.path.basename(item["name"]) or "upload"',
      '    safe(src,True)',
      '    redirect=SafeRedirect(); redirect.allow_private=True',
      '    opener=urllib.request.build_opener(redirect)',
      `    dst=os.path.join("${mountPath}",name)`,
      '    try:',
      '        with opener.open(request(src,True), timeout=60) as r, open(dst,"wb") as f:',
      '            while True:',
      '                chunk=r.read(1048576)',
      '                if not chunk: break',
      '                f.write(chunk)',
      '        print(f"notebook file ready: {dst}", flush=True)',
      '    except Exception as e:',
      // One unreadable attachment must not stop the other twenty from arriving:
      // the notebook sees the files that made it and fails on the one it needs.
      '        print(f"could not download {name}: {e}", file=sys.stderr, flush=True)',
    ].join('\n');
    return `set -eu; python3 - <<'PYEOF'\n${py}\nPYEOF`;
  }

  private buildEvaluationFetchCommand(mountPath: string): string {
    const py = [
      ...this.safeFetchPrelude('evaluation'),
      "batch=os.environ.get('EVALUATION_INPUTS_B64','')",
      "url=os.environ.get('EVALUATION_INPUT_URL','')",
      "ext=os.environ.get('EVALUATION_FILE_EXT','')",
      "inputs=json.loads(base64.b64decode(batch)) if batch else [{'url':url,'fileExtension':ext,'allowPrivate':True}]",
      'last=None',
      'for index,item in enumerate(inputs):',
      '    src=item["url"]',
      '    allow_private=bool(item.get("allowPrivate",False))',
      '    safe(src,allow_private)',
      '    redirect=SafeRedirect(); redirect.allow_private=allow_private',
      '    opener=urllib.request.build_opener(redirect)',
      `    dst=(f"${mountPath}/input-{index:03d}" if batch else f"${mountPath}/input")+item.get("fileExtension","")`,
      '    for attempt in range(30):',
      '        try:',
      '            with opener.open(request(src,allow_private), timeout=60) as r, open(dst,"wb") as f:',
      '                total=0',
      '                while True:',
      '                    chunk=r.read(1048576)',
      '                    if not chunk: break',
      '                    total+=len(chunk)',
      "                    if total>26214400: raise ValueError('evaluation input exceeds 25 MiB')",
      '                    f.write(chunk)',
      '            print(f"evaluation input downloaded to {dst}", flush=True); break',
      '        except Exception as e:',
      '            last=e; print(f"attempt {attempt+1} failed: {e}", flush=True); time.sleep(2)',
      '    else:',
      '        print(f"failed to download evaluation input from {src}: {last}", file=sys.stderr); sys.exit(1)',
    ].join('\n');
    // Heredoc keeps the python source free of shell interpolation.
    return `set -eu; python3 - <<'PYEOF'\n${py}\nPYEOF`;
  }

  /**
   * Follow the logs of a Job this process did not start.
   *
   * A scan outlives an API restart: the Job keeps running and the CLI reports
   * its own result over REST, but the process that was streaming the Job's
   * output is gone, so the run finished with no stored log at all. Re-attaching
   * on boot restores it — without the live tail for the part that was missed,
   * which nothing kept.
   */
  async followExistingJob(
    jobName: string,
    onLogChunk: CliJobLogHandler,
    namespace = this.namespace,
  ): Promise<{ succeeded: boolean; exitCode?: number }> {
    await this.ensureKubernetesClients();
    const result = await this.waitForJobCompletion(
      namespace,
      jobName,
      onLogChunk,
    );
    return { succeeded: result.succeeded, exitCode: result.exitCode };
  }

  private async waitForJobCompletion(
    namespace: string,
    jobName: string,
    onLogChunk?: CliJobLogHandler,
    options?: {
      onStatusUpdate?: (line: string) => Promise<void> | void;
      pollIntervalMs?: number;
    },
  ): Promise<{
    succeeded: boolean;
    exitCode?: number;
    output: string;
    failureContext?: string;
  }> {
    if (!this.batchApi) {
      throw new Error('Kubernetes batch API is not initialized');
    }

    const deadlineMs =
      Date.now() + this.intEnv('K8S_CLI_JOB_WAIT_TIMEOUT_SECONDS', 3600) * 1000;
    const pollMs =
      options?.pollIntervalMs ??
      this.intEnv('K8S_CLI_JOB_POLL_INTERVAL_MS', 2000);
    let latestOutput = '';
    let lastStatusLine = '';
    let pollCount = 0;

    while (Date.now() <= deadlineMs) {
      // Only stream pod logs during active polling when a caller wants live
      // chunks (or on every 3rd poll) to reduce Kubernetes API log-read load
      // on long-running jobs (G-07); final logs are always read on completion.
      if (onLogChunk || pollCount % 3 === 0) {
        latestOutput = await this.syncJobLogs(
          namespace,
          jobName,
          latestOutput,
          onLogChunk,
        );
      }
      pollCount += 1;
      if (options?.onStatusUpdate && !latestOutput) {
        const pod = await this.findJobPod(namespace, jobName);
        const statusLine = this.describePodWaitStatus(pod);
        if (statusLine && statusLine !== lastStatusLine) {
          lastStatusLine = statusLine;
          await options.onStatusUpdate(statusLine);
        }
      }
      let job: V1Job;
      try {
        const response = await (this.batchApi as any).readNamespacedJob({
          namespace,
          name: jobName,
        });
        job = this.unwrapBody<V1Job>(response);
      } catch (error: any) {
        if (this.isCannotParseContentError(error)) {
          this.logger.warn(
            `readNamespacedJob(${namespace}/${jobName}) response had no Content-Type; retrying poll.`,
          );
          await new Promise((resolve) => setTimeout(resolve, pollMs));
          continue;
        }
        const statusCode =
          error?.code ?? error?.statusCode ?? error?.body?.code;
        if (statusCode === 404) {
          latestOutput = await this.syncJobLogs(
            namespace,
            jobName,
            latestOutput,
            onLogChunk,
          );
          return {
            succeeded: false,
            exitCode: undefined,
            output: latestOutput,
            failureContext: `Kubernetes Job ${namespace}/${jobName} was not found. It may have been deleted by TTL, evicted, or cleaned up before the status could be read.`,
          };
        }
        throw error;
      }
      const status = job.status;
      if ((status?.succeeded || 0) > 0) {
        latestOutput = await this.syncJobLogs(
          namespace,
          jobName,
          latestOutput,
          onLogChunk,
        );
        return { succeeded: true, exitCode: 0, output: latestOutput };
      }
      if ((status?.failed || 0) > 0) {
        const pod = await this.findJobPod(namespace, jobName);
        const exitCode = this.extractExitCodeFromPod(pod);
        latestOutput = await this.syncJobLogs(
          namespace,
          jobName,
          latestOutput,
          onLogChunk,
        );
        const failureContext = await this.buildFailureContext(
          namespace,
          pod,
          exitCode,
        );
        return {
          succeeded: false,
          exitCode,
          output: latestOutput,
          failureContext,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }

    throw new Error(
      `Timed out waiting for CLI Job ${namespace}/${jobName} completion`,
    );
  }

  private async readJobLogs(
    namespace: string,
    jobName: string,
  ): Promise<string> {
    if (!this.coreApi) {
      throw new Error('Kubernetes core API is not initialized');
    }

    const pod = await this.findJobPod(namespace, jobName);
    if (!pod?.metadata?.name) {
      return '';
    }

    const containerName = pod.spec?.containers?.[0]?.name;
    try {
      const response = await (this.coreApi as any).readNamespacedPodLog({
        namespace,
        name: pod.metadata.name,
        container: containerName,
        timestamps: false,
      });
      const body = this.unwrapBody<string>(response);
      if (typeof body === 'string') {
        return body;
      }
      if (body && typeof (body as any).toString === 'function') {
        return (body as any).toString();
      }
      return '';
    } catch (error: any) {
      if (this.isCannotParseContentError(error)) {
        this.logger.warn(
          `readNamespacedPodLog(${namespace}/${pod.metadata.name}) response had no Content-Type; returning empty logs.`,
        );
        return '';
      }
      throw error;
    }
  }

  private async syncJobLogs(
    namespace: string,
    jobName: string,
    previousOutput: string,
    onLogChunk?: CliJobLogHandler,
  ): Promise<string> {
    let latestOutput: string;

    try {
      latestOutput = await this.readJobLogs(namespace, jobName);
    } catch (error: any) {
      if (!this.isLogUnavailable(error)) {
        throw error;
      }
      return previousOutput;
    }

    // A read that comes back empty -- or shorter than what we already have --
    // is an unavailable read, not a shrinking log: `findJobPod` finds no pod
    // while the Job is between attempts, and a response with no Content-Type
    // yields ''. Adopting it as the cursor would make the NEXT good read look
    // like a brand-new log and re-emit every line already stored, so the run's
    // output is duplicated rather than lost. Covers `latestOutput ===
    // previousOutput` too.
    if (previousOutput.startsWith(latestOutput)) {
      return previousOutput;
    }

    if (!onLogChunk) {
      return latestOutput;
    }

    const nextChunk = latestOutput.startsWith(previousOutput)
      ? latestOutput.slice(previousOutput.length)
      : latestOutput;
    if (nextChunk) {
      await onLogChunk(nextChunk);
    }

    return latestOutput;
  }

  private async findJobPod(
    namespace: string,
    jobName: string,
  ): Promise<V1Pod | undefined> {
    if (!this.coreApi) {
      return undefined;
    }

    try {
      const response = await (this.coreApi as any).listNamespacedPod({
        namespace,
        labelSelector: `job-name=${jobName}`,
      });
      const podList = this.unwrapBody<V1PodList>(response);
      const pods = [...(podList.items || [])];
      pods.sort((a, b) => {
        const aTime = a.metadata?.creationTimestamp
          ? new Date(a.metadata.creationTimestamp).getTime()
          : 0;
        const bTime = b.metadata?.creationTimestamp
          ? new Date(b.metadata.creationTimestamp).getTime()
          : 0;
        return bTime - aTime;
      });
      return pods[0];
    } catch (error: any) {
      if (this.isCannotParseContentError(error)) {
        this.logger.warn(
          `listNamespacedPod(${namespace}, job-name=${jobName}) response had no Content-Type; returning undefined.`,
        );
        return undefined;
      }
      throw error;
    }
  }

  private describePodWaitStatus(pod?: V1Pod): string | null {
    if (!pod?.metadata?.name) {
      return 'Waiting for Kubernetes to create test pod...';
    }
    const phase = pod.status?.phase || 'Pending';
    const waiting = pod.status?.containerStatuses
      ?.map((cs) => cs.state?.waiting)
      .find((w) => Boolean(w?.reason));
    if (waiting?.reason) {
      const detail = waiting.message ? ` — ${waiting.message}` : '';
      return `Pod ${pod.metadata.name}: ${waiting.reason}${detail}`;
    }
    const unschedulable = pod.status?.conditions?.find(
      (c) => c.type === 'PodScheduled' && c.status === 'False' && c.message,
    );
    if (unschedulable) {
      return `Pod ${pod.metadata.name} queued: ${unschedulable.message}`;
    }
    return `Pod ${pod.metadata.name} phase: ${phase}`;
  }

  private extractExitCodeFromPod(pod?: V1Pod): number | undefined {
    const statuses = pod?.status?.containerStatuses || [];
    for (const status of statuses) {
      const exitCode = status.state?.terminated?.exitCode;
      if (typeof exitCode === 'number') {
        return exitCode;
      }
    }
    return undefined;
  }

  private extractTerminationReason(pod?: V1Pod): string | undefined {
    const statuses = pod?.status?.containerStatuses || [];
    for (const status of statuses) {
      const reason =
        status.state?.terminated?.reason ||
        status.lastState?.terminated?.reason;
      if (reason) {
        return reason;
      }
    }
    return undefined;
  }

  private async fetchPodWarningEvents(
    namespace: string,
    podName: string,
  ): Promise<string> {
    if (!this.coreApi) {
      return '';
    }
    try {
      const response = await (this.coreApi as any).listNamespacedEvent({
        namespace,
        fieldSelector: `involvedObject.name=${podName},type=Warning`,
      });
      const eventList = this.unwrapBody<any>(response);
      const items: any[] = eventList?.items || [];
      if (items.length === 0) {
        return '';
      }
      return items
        .map((e: any) =>
          `  [${e.reason ?? 'Unknown'}] ${e.message ?? ''}`.trimEnd(),
        )
        .join('\n');
    } catch (error) {
      if (!this.loggedEventsWarning) {
        this.loggedEventsWarning = true;
        this.logger.warn(
          `Could not list pod warning events in namespace '${namespace}' (check RBAC for events): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return '';
    }
  }

  private async buildFailureContext(
    namespace: string,
    pod: V1Pod | undefined,
    exitCode: number | undefined,
  ): Promise<string> {
    const lines: string[] = [];

    const reason = this.extractTerminationReason(pod);
    if (reason) {
      lines.push(`Termination reason: ${reason}`);
    }

    if (pod?.metadata?.name) {
      const events = await this.fetchPodWarningEvents(
        namespace,
        pod.metadata.name,
      );
      if (events) {
        lines.push(`Kubernetes warning events:\n${events}`);
      }
    }

    if (lines.length === 0 && exitCode !== undefined) {
      lines.push(`Pod exited with code ${exitCode}`);
    }

    return lines.join('\n\n');
  }

  private intEnv(name: string, defaultValue: number): number {
    const raw = process.env[name];
    if (!raw) {
      return defaultValue;
    }
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) ? defaultValue : parsed;
  }

  private resolveCleanupPolicy(): JobCleanupPolicy {
    const raw = (
      process.env.K8S_CLI_JOB_CLEANUP_POLICY ||
      process.env.CLASSIFYRE_K8S_CLI_JOB_CLEANUP_POLICY ||
      'always'
    )
      .trim()
      .toLowerCase();

    if (raw === 'none' || raw === 'failed' || raw === 'always') {
      return raw;
    }

    this.logger.warn(
      `Unknown K8S_CLI_JOB_CLEANUP_POLICY="${raw}", falling back to "always".`,
    );
    return 'always';
  }

  private shouldCleanupJob(reason: 'success' | 'failure' | 'error'): boolean {
    switch (this.cleanupPolicy) {
      case 'always':
        return true;
      case 'failed':
        return reason !== 'success';
      case 'none':
      default:
        return false;
    }
  }

  private async deleteJobBestEffort(
    namespace: string,
    jobName: string,
  ): Promise<void> {
    if (!this.batchApi) {
      return;
    }

    try {
      await (this.batchApi as any).deleteNamespacedJob({
        name: jobName,
        namespace,
        propagationPolicy: 'Background',
      });
    } catch (error: any) {
      if (this.isNotFound(error)) {
        return;
      }
      if (this.isCannotParseContentError(error)) {
        this.logger.warn(
          `deleteNamespacedJob(${namespace}/${jobName}) response had no Content-Type; treating as deleted.`,
        );
        return;
      }
      this.logger.warn(
        `Failed to clean up CLI Job ${namespace}/${jobName}: ${error?.message || error}`,
      );
    }
  }

  /**
   * How much of the node's disk a job may fill. The request is always set too:
   * without one Kubernetes takes the limit for it, and a job would wait for a
   * node with that much free.
   */
  private setDisk(
    resources: V1ResourceRequirements,
    request: string | undefined,
    limit: string | undefined,
  ): void {
    if (request) {
      resources.requests = {
        ...resources.requests,
        'ephemeral-storage': request,
      };
    }
    if (request && limit) {
      resources.limits = { ...resources.limits, 'ephemeral-storage': limit };
    }
  }

  private setEnvValue(
    envMap: Map<string, V1EnvVar>,
    name: string,
    value?: string,
  ): void {
    if (!value) {
      return;
    }
    envMap.set(name, { name, value });
  }

  private unwrapBody<T>(response: any): T {
    if (response?.body !== undefined) {
      return response.body as T;
    }
    if (response?.response?.body !== undefined) {
      return response.response.body as T;
    }
    return response as T;
  }

  private isCannotParseContentError(error: any): boolean {
    const message =
      error?.message || error?.body?.message || error?.response?.body?.message;
    return (
      typeof message === 'string' && message.includes('Cannot parse content')
    );
  }

  private isAlreadyExists(error: any): boolean {
    const status =
      error?.response?.statusCode || error?.statusCode || error?.status;
    if (status === 409) {
      return true;
    }
    const reason = error?.body?.reason || error?.response?.body?.reason;
    return reason === 'AlreadyExists';
  }

  private isNotFound(error: any): boolean {
    const status =
      error?.response?.statusCode || error?.statusCode || error?.status;
    if (status === 404) {
      return true;
    }
    // ApiException from @kubernetes/client-node formats the message as
    // "HTTP-Code: 404\nBody: ..." and stores body as a JSON string, not
    // a parsed object, so we must handle both shapes.
    if (
      typeof error?.message === 'string' &&
      /HTTP-Code:\s*404\b/.test(error.message)
    ) {
      return true;
    }
    const rawBody = error?.body ?? error?.response?.body;
    let body: Record<string, unknown> | null = null;
    if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)) {
      body = rawBody as Record<string, unknown>;
    } else if (typeof rawBody === 'string') {
      try {
        body = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        /* ignore */
      }
    }
    return body?.['reason'] === 'NotFound';
  }

  private isLogUnavailable(error: any): boolean {
    const status =
      error?.response?.statusCode || error?.statusCode || error?.status;
    const message =
      error?.body?.message ||
      error?.response?.body?.message ||
      error?.message ||
      '';
    if (status === 404 || this.isNotFound(error)) {
      return true;
    }
    if (status === 400) {
      return (
        typeof message === 'string' &&
        /waiting to start|PodInitializing|ContainerCreating|container .+ is not available/i.test(
          message,
        )
      );
    }
    if (typeof message === 'string') {
      return /waiting to start|PodInitializing|ContainerCreating|container .+ is not available/i.test(
        message,
      );
    }
    return false;
  }

  private async ensureKubernetesClients(): Promise<void> {
    if (!this.enabled) {
      return;
    }

    if (this.batchApi && this.coreApi) {
      return;
    }

    const k8sModule =
      this.k8sModule || (await import('@kubernetes/client-node'));
    this.k8sModule = k8sModule;

    const kubeConfig = new k8sModule.KubeConfig();
    if (process.env.KUBECONFIG || process.env.K8S_KUBECONFIG) {
      kubeConfig.loadFromFile(
        process.env.KUBECONFIG || process.env.K8S_KUBECONFIG!,
      );
    } else {
      kubeConfig.loadFromCluster();
    }

    this.kc = kubeConfig;
    this.batchApi = kubeConfig.makeApiClient(k8sModule.BatchV1Api);
    this.coreApi = kubeConfig.makeApiClient(k8sModule.CoreV1Api);
  }
}

const MEMORY_UNITS: Record<string, number> = {
  '': 1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  Ki: 1024,
  Mi: 1024 ** 2,
  Gi: 1024 ** 3,
  Ti: 1024 ** 4,
};

/** 70 % of a Kubernetes memory quantity, as DuckDB's `memory_limit` ("1433MB"). */
export function queryEngineMemory(limit: string | undefined): string | null {
  const match = /^(\d+(?:\.\d+)?)([a-zA-Z]*)$/.exec((limit ?? '').trim());
  if (!match) return null;
  const factor = MEMORY_UNITS[match[2]];
  if (factor === undefined) return null;
  const megabytes = Math.floor((Number(match[1]) * factor * 0.7) / 1e6);
  return megabytes >= 64 ? `${megabytes}MB` : null;
}

/** Whole cores of a Kubernetes CPU quantity ("1500m" → 1, "2" → 2), at least 1. */
export function queryEngineThreads(limit: string | undefined): number | null {
  const value = (limit ?? '').trim();
  if (!value) return null;
  const cores = value.endsWith('m')
    ? Number(value.slice(0, -1)) / 1000
    : Number(value);
  return Number.isFinite(cores) && cores > 0
    ? Math.max(1, Math.floor(cores))
    : null;
}
