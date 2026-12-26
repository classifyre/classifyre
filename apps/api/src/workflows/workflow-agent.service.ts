import type { VisualQueryContractColumn } from '@workspace/schemas/visual-query';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { workflowPrincipal } from '../data-query/data-principal';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import {
  staticProblems,
  WorkflowChatService,
  writtenBy,
} from './workflow-chat.service';
import { workflowDefinition } from './workflow-rules';
import type {
  WorkflowDetailDto,
  WorkflowRunDetailDto,
  WorkflowRunDto,
  WorkflowSnapshotDto,
} from './workflows.dto';
import { WorkflowsService } from './workflows.service';

/** Clients give up on a tool after a minute, so waiting ends before that. */
export const MAX_WAIT_SECONDS = 45;
const POLL_MS = 1000;
/** Of one cell's printed output: enough to debug with, not a data export. */
const MAX_PRINTED = 4000;

export interface AgentWorkflowUpdate {
  workflowId: string;
  revision: number;
  note: string;
  name?: string;
  description?: string;
  cells?: { id?: string; type?: 'code' | 'markdown'; source?: string }[];
  inputs?: { name: string; table: string }[];
  outputs?: {
    name: string;
    description?: string;
    columns?: VisualQueryContractColumn[];
  }[];
  packages?: string[];
}

/**
 * Workflows for an agent somebody connected over MCP
 * (docs/prd/WF-workflows.md §6b). It acts as that person and through the same
 * service as the page, but only in workflows whose owner switched it on, and
 * it never sets a variable, a secret or a schedule.
 */
@Injectable()
export class WorkflowAgentService {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly chat: WorkflowChatService,
    private readonly catalog: QueryCatalogService,
  ) {}

  async list() {
    return (await this.workflows.list()).map((workflow) => ({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      owner: workflow.owner.displayName,
      yours: workflow.mine,
      builds: workflow.outputs.map((output) => output.name),
      schedule: workflow.scheduleEnabled ? workflow.scheduleCron : null,
      lastRun: workflow.lastRun
        ? {
            status: workflow.lastRun.status,
            finishedAt: workflow.lastRun.finishedAt,
          }
        : null,
    }));
  }

  /** The notebook and its tables, with the columns the code will really get. */
  async read(id: string) {
    const workflow = await this.workflows.get(id);
    const catalog = await this.catalog.catalog(
      workflowPrincipal(await this.catalog.requestPrincipal()),
    );
    const tables = new Map(
      catalog.sources.flatMap((source) =>
        source.tables.map((table) => [table.assetId, table] as const),
      ),
    );
    return {
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      revision: workflow.revision,
      owner: workflow.owner.displayName,
      youMayChangeIt: workflow.mine && workflow.agentAccess,
      ...(workflow.mine && workflow.agentAccess
        ? {}
        : { whyNot: refusal(workflow) }),
      cells: workflow.cells,
      inputs: workflow.inputs.map(({ name, assetId }) => {
        const table = tables.get(assetId);
        return {
          name,
          table: table?.sqlName ?? null,
          columns: table?.canQuery
            ? table.columns.map((column) =>
                [
                  column.name,
                  column.type,
                  column.access === 'mask'
                    ? `[masked: ${column.mask ?? 'redact'}]`
                    : column.access
                      ? '[never delivered]'
                      : '',
                ]
                  .filter(Boolean)
                  .join(' '),
              )
            : (table?.reason ?? 'You may not query this table.'),
        };
      }),
      // Its canvas is for people: long, and nothing a run looks at.
      outputs: workflow.outputs.map(({ design: _canvas, ...output }) => output),
      packages: workflow.packages,
      runsOn: workflow.engineSourceId
        ? `Spark: ${workflow.engineName ?? 'a source that is gone'}`
        : 'Classifyre',
      resultsKeptIn: workflow.storage
        ? `${workflow.storage.sourceName}, bucket ${workflow.storage.bucket}`
        : workflow.canKeepResults
          ? 'This server'
          : 'Not chosen yet. Only the person can choose it, under "Keep files in" in Settings; until then a run with outputs is refused.',
      dataProducts: workflow.dataProducts.map((product) => ({
        name: product.name,
        id: product.id,
        port: `products.${product.slug}.${product.portName}`,
        // Such an output can be neither removed nor renamed.
        sharesOutput: product.output,
        published: product.published,
      })),
      variableNames: Object.keys(workflow.variables),
      secretNames: workflow.secretNames,
      schedule: workflow.scheduleEnabled
        ? { cron: workflow.scheduleCron, timezone: workflow.scheduleTimezone }
        : null,
      publishedTables: workflow.results.map(({ name, sqlName, reason }) => ({
        name,
        sqlName,
        ...(reason ? { cannotQuery: reason } : {}),
      })),
      lastRun: workflow.lastRun ? { ...runFacts(workflow.lastRun) } : null,
    };
  }

  /** The agent's own creation: it may go on with it. */
  async create(name: string, description?: string) {
    const created = await this.workflows.create(
      { name, description },
      { agentAccess: true },
    );
    return this.read(created.id);
  }

  async update(change: AgentWorkflowUpdate) {
    const workflow = await this.editable(change.workflowId);
    if (change.revision !== workflow.revision) {
      throw new BadRequestException(
        `Nothing was saved: this workflow is at revision ${workflow.revision} by now, not ${change.revision}. Somebody changed it. Read it again and apply your change to what is there.`,
      );
    }
    const problems: string[] = [];
    const { cells, inputs, outputs, packages } = await this.chat.resolve(
      { cells: workflow.cells, outputs: workflow.outputs },
      {
        type: 'set_workflow',
        ...(change.cells ? { cells: change.cells } : {}),
        ...(change.inputs ? { inputs: change.inputs } : {}),
        ...(change.outputs ? { outputs: change.outputs } : {}),
        ...(change.packages ? { packages: change.packages } : {}),
      },
      problems,
    );
    const tables = inputs?.flatMap(({ name, assetId }) =>
      assetId ? [{ name, assetId }] : [],
    );
    const definition = workflowDefinition({
      cells: cells ?? workflow.cells,
      inputs: tables ?? workflow.inputs,
      // The canvas is the person's: agents are not told of it, and keep it.
      outputs:
        outputs?.map((output) => ({
          ...output,
          design: workflow.outputs.find(({ name }) => name === output.name)
            ?.design,
        })) ?? workflow.outputs,
      packages: packages ?? workflow.packages,
      variables: workflow.variables,
      engineSourceId: workflow.engineSourceId,
      storagePlaceId: workflow.storagePlaceId,
    });
    // Without the tables that were not found every read of them would be
    // reported a second time.
    if (!problems.length) {
      problems.push(
        ...staticProblems(definition, {
          variables: Object.keys(workflow.variables),
          secrets: workflow.secretNames,
        }),
      );
    }
    if (problems.length) {
      throw new BadRequestException(
        `Nothing was saved. Correct this first:\n- ${problems.join('\n- ')}`,
      );
    }
    const saved = await this.workflows.update(workflow.id, {
      revision: change.revision,
      note: change.note,
      ...(change.name === undefined ? {} : { name: change.name }),
      ...(change.description === undefined
        ? {}
        : { description: change.description }),
      ...(cells ? { cells: definition.cells } : {}),
      ...(inputs ? { inputs: definition.inputs } : {}),
      ...(outputs ? { outputs: definition.outputs } : {}),
      ...(packages ? { packages: definition.packages } : {}),
    });
    return {
      workflowId: saved.id,
      revision: saved.revision,
      saved: saved.revision > workflow.revision,
      cells: saved.cells.map(({ id, type }) => ({ id, type })),
      next: 'Test it with test_workflow.',
    };
  }

  /** Start a run of what is saved, and wait a while for how it ends. */
  async start(
    workflowId: string,
    kind: 'RUN' | 'TEST' | 'CELL',
    options: { cellId?: string; waitSeconds?: number },
  ) {
    const workflow = await this.editable(workflowId);
    const run = await this.workflows.start(workflow.id, {
      kind,
      ...(options.cellId ? { targetCellId: options.cellId } : {}),
    });
    return this.follow(workflow, run.id, options.waitSeconds);
  }

  async run(workflowId: string, runId: string, waitSeconds?: number) {
    return this.follow(
      await this.workflows.get(workflowId),
      runId,
      waitSeconds ?? 0,
    );
  }

  async runs(workflowId: string) {
    return (await this.workflows.listRuns(workflowId))
      .slice(0, 20)
      .map((run) => runFacts(run));
  }

  async cancel(workflowId: string, runId: string) {
    const workflow = await this.editable(workflowId);
    await this.runOf(workflow, runId);
    await this.workflows.cancel(runId);
    return this.follow(workflow, runId, 0);
  }

  async versions(workflowId: string) {
    return (await this.workflows.listVersions(workflowId)).slice(0, 50);
  }

  async version(workflowId: string, revision: number) {
    const { snapshot, previous, ...version } = await this.workflows.getVersion(
      workflowId,
      revision,
    );
    return {
      ...version,
      snapshot: byName(snapshot),
      previous: previous ? byName(previous) : null,
    };
  }

  async restore(workflowId: string, version: number, revision: number) {
    const workflow = await this.editable(workflowId);
    const { snapshot } = await this.workflows.getVersion(workflowId, version);
    const { id, revision: now } = await this.workflows.restore(
      workflowId,
      version,
      { revision },
      { keepSettings: true },
    );
    const others = [
      ...new Set([
        ...Object.keys(snapshot.variables),
        ...Object.keys(workflow.variables),
      ]),
    ].filter((name) => snapshot.variables[name] !== workflow.variables[name]);
    return {
      workflowId: id,
      revision: now,
      restoredFrom: version,
      ...(others.length
        ? {
            variablesNotRestored: others,
            next: 'These variables were different in that version and stay as they are now. Ask the person to set them under Settings if the code needs the old ones.',
          }
        : {}),
    };
  }

  // -- helpers ---------------------------------------------------------------

  private async editable(id: string): Promise<WorkflowDetailDto> {
    const workflow = await this.workflows.get(id);
    if (!workflow.mine || !workflow.agentAccess) {
      throw new ForbiddenException(refusal(workflow));
    }
    return workflow;
  }

  private async runOf(
    workflow: WorkflowDetailDto,
    runId: string,
  ): Promise<WorkflowRunDetailDto> {
    const run = await this.workflows.getRun(runId);
    if (run.workflowId !== workflow.id) {
      throw new BadRequestException('That run is of another workflow.');
    }
    return run;
  }

  private async follow(
    workflow: WorkflowDetailDto,
    runId: string,
    waitSeconds = MAX_WAIT_SECONDS,
  ) {
    const until = Date.now() + Math.min(waitSeconds, MAX_WAIT_SECONDS) * 1000;
    let run = await this.runOf(workflow, runId);
    while (!isOver(run) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      run = await this.runOf(workflow, runId);
    }
    const written = writtenBy(run.result);
    return {
      ...runFacts(run),
      // What the code printed is data: only for who the owner let in.
      ...(workflow.mine && workflow.agentAccess
        ? { cells: printedBy(run.result) }
        : {}),
      ...(written?.length ? { written } : {}),
      ...(isOver(run)
        ? {}
        : {
            next: `It is still going. Call get_workflow_run with runId "${run.id}" to wait on.`,
          }),
    };
  }
}

function refusal(workflow: Pick<WorkflowDetailDto, 'mine' | 'owner'>): string {
  return workflow.mine
    ? 'Agents may not change or run this workflow yet. Ask the person to open it in Classifyre, choose "Connect an agent" and switch on "Agents may edit and run this workflow".'
    : `Only its owner, ${workflow.owner.displayName}, changes or runs this workflow. You can read it.`;
}

/** Variables by name only, as `read` has them. */
function byName({ variables, ...snapshot }: WorkflowSnapshotDto) {
  return { ...snapshot, variableNames: Object.keys(variables) };
}

const isOver = (run: Pick<WorkflowRunDto, 'status'>) =>
  ['SUCCESS', 'ERROR', 'CANCELLED'].includes(run.status);

function runFacts(run: WorkflowRunDto) {
  return {
    runId: run.id,
    kind: run.kind,
    status: run.status,
    revision: run.revision,
    ...(run.error ? { error: run.error } : {}),
    ...(run.outputs.length
      ? {
          outputs: run.outputs.map(({ name, rowCount }) => ({
            name,
            rowCount,
          })),
        }
      : {}),
    published: run.published,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}

/** Each cell's printed output as text; pictures are only named. */
function printedBy(result: unknown) {
  const cells = (result as { cells?: unknown } | null)?.cells;
  return (Array.isArray(cells) ? cells : []).map((entry) => {
    const cell = entry as {
      cellId: string;
      status?: string;
      durationMs?: number;
      outputs?: {
        type: string;
        text?: string;
        data?: Record<string, string>;
        ename?: string;
        evalue?: string;
      }[];
    };
    const printed = (cell.outputs ?? [])
      .map((output) =>
        output.type === 'stream'
          ? (output.text ?? '')
          : output.type === 'error'
            ? `${output.ename}: ${output.evalue}`
            : (output.data?.['text/plain'] ??
              output.data?.['application/json'] ??
              `[${Object.keys(output.data ?? {}).join(', ')}]`),
      )
      .join('\n');
    return {
      cellId: cell.cellId,
      ...(cell.status ? { status: cell.status } : {}),
      ...(cell.durationMs === undefined ? {} : { durationMs: cell.durationMs }),
      ...(printed
        ? {
            printed:
              printed.length > MAX_PRINTED
                ? `${printed.slice(0, MAX_PRINTED)}… (cut)`
                : printed,
          }
        : {}),
    };
  });
}
