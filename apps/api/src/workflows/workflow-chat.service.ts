import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { WorkflowRun } from '@prisma/client';
import completions from '@workspace/schemas/notebook_completions';
import runtime from '@workspace/schemas/notebook_runtime_packages';
import type {
  AssistantWorkflowAction,
  AssistantWorkflowCheck,
} from '@workspace/schemas/assistant';
import { workflowPrincipal } from '../data-query/data-principal';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { userRef } from '../identity/actor-ref';
import { PrismaService } from '../prisma.service';
import {
  workflowDefinition,
  type WorkflowCell,
  type WorkflowDefinition,
  type WorkflowOutput,
} from './workflow-rules';
import { WorkflowIdentityService } from './workflow-identity.service';
import type { RunError } from './workflow-publisher.service';
import { WorkflowRunsService } from './workflow-runs.service';

/** How long the chat waits for its test before it says "not tested". */
const TEST_WAIT_MS = 8 * 60 * 1000;
const POLL_MS = 1000;

interface SdkMember {
  label: string;
  kind: string;
  detail?: string;
  documentation?: string;
}
const SDK = (
  completions as unknown as {
    objects: { workflow: { ctx: { members: SdkMember[] } } };
  }
).objects.workflow.ctx.members;
const SDK_NAMES = new Set(SDK.map((member) => member.label));

/** The SDK as the code that runs describes itself (notebook_completions.json). */
export function sdkReference(): string {
  const packages = (
    runtime as unknown as {
      packages: { name: string; availability: string }[];
    }
  ).packages;
  const named = (when: string) =>
    packages
      .filter((entry) => entry.availability === when)
      .map((entry) => entry.name)
      .join(', ');
  return [
    '## The SDK: everything `ctx` has, and nothing else',
    'Every cell starts from: from classifyre import ctx',
    ...SDK.map(
      (member) =>
        `### ctx.${member.label}${member.detail ? (member.kind === 'property' ? `: ${member.detail}` : member.detail) : ''}\n${member.documentation ?? ''}`,
    ),
    '## Libraries',
    `Always there: pyarrow, ${named('always')}. Installed by themselves when a cell imports them: ${named('on-demand')}.`,
    'Anything else, pandas and polars too, must be listed in packages.',
  ].join('\n');
}

/** What the page sends about the notebook, as far as it is well formed. */
export interface ChatPage {
  workflowId: string | null;
  cells: unknown;
  inputs: { name: string; assetId: string }[];
  outputs: unknown;
  packages: unknown;
  /**
   * The Spark source chosen on the page, saved or not; missing leaves the
   * saved one. Only the person sets it, and a run asks again if they may.
   */
  engineSourceId?: string | null;
  /** The person let the chat run code that holds their variables and secrets. */
  mayUseSecrets: boolean;
}

export interface ChatCheck {
  /** What the model has to correct; none when the proposal can be shown. */
  problems: string[];
  /** The proposal with real tables behind it, when the page could take it. */
  action?: AssistantWorkflowAction;
}

/**
 * What code calls by name, from its text alone: `ctx.read("orders")`. A
 * setting read with a default, `ctx.var("REGION", "EU")`, need not exist.
 */
function calls(cells: readonly WorkflowCell[], method: string): Set<string> {
  const required =
    method === 'var' || method === 'secret' ? '(?!\\s*,\\s*[^\\s)])' : '';
  const pattern = new RegExp(
    `\\bctx\\.${method}\\(\\s*(?:name\\s*=\\s*)?(['"])([^'"\\n]+)\\1${required}`,
    'g',
  );
  return new Set(
    cells.flatMap((cell) =>
      cell.type === 'code'
        ? [...withoutComments(cell.source).matchAll(pattern)].map((m) => m[2])
        : [],
    ),
  );
}
const withoutComments = (source: string) => source.replace(/^\s*#.*$/gm, '');

/** What is wrong with a notebook without running it. */
export function staticProblems(
  definition: WorkflowDefinition,
  settings: { variables: string[]; secrets: string[] },
): string[] {
  const problems: string[] = [];
  const code = definition.cells
    .filter((cell) => cell.type === 'code')
    .map((cell) => withoutComments(cell.source))
    .join('\n');
  const unknown = new Set(
    [...code.matchAll(/\bctx\.([A-Za-z_]\w*)/g)]
      .map((match) => match[1])
      .filter((name) => !SDK_NAMES.has(name)),
  );
  for (const name of unknown) {
    problems.push(
      `ctx.${name} does not exist. ctx has: ${[...SDK_NAMES].join(', ')}.`,
    );
  }
  const declared = (
    method: string,
    names: string[],
    missing: (name: string) => string,
  ) => {
    for (const name of calls(definition.cells, method)) {
      if (!names.includes(name)) problems.push(missing(name));
    }
  };
  const inputs = definition.inputs.map((entry) => entry.name);
  const outputs = definition.outputs.map((entry) => entry.name);
  for (const method of ['read', 'open', 'spark_read']) {
    declared(
      method,
      inputs,
      (name) =>
        `ctx.${method}("${name}"): no input has that name. Inputs: ${inputs.join(', ') || 'none'}. Add it to inputs in the same set_workflow.`,
    );
  }
  if (
    !definition.engineSourceId &&
    /\bctx\.(spark|spark_read)\b/.test(code) &&
    SDK_NAMES.has('spark')
  ) {
    problems.push(
      'ctx.spark and ctx.spark_read need a Spark source, and this workflow runs in Classifyre. Only the person can choose one, under "Runs on" in Settings: use ctx.sql and ctx.open instead, or ask them to.',
    );
  }
  declared(
    'write',
    outputs,
    (name) =>
      `ctx.write("${name}"): no output has that name. Outputs: ${outputs.join(', ') || 'none'}. Add it to outputs in the same set_workflow.`,
  );
  declared(
    'var',
    settings.variables,
    (name) =>
      `ctx.var("${name}"): there is no such variable. Variables: ${settings.variables.join(', ') || 'none'}. Only the person can add one, under Settings: write the value into the code, or give ctx.var a default.`,
  );
  declared(
    'secret',
    settings.secrets,
    (name) =>
      `ctx.secret("${name}"): there is no such secret. Secrets: ${settings.secrets.join(', ') || 'none'}. Only the person can add one, under Settings: ask them to before you propose code that needs it.`,
  );
  return problems;
}

/** The test failed on the way to the code, not because of it. */
const NOT_THE_CODE = new Set(['refused', 'not_started', 'lost', 'no_result']);

/**
 * The chat's check of its own code (docs/prd/WF-workflows.md §6): names are
 * resolved against what the person may really query, the code is held against
 * the SDK, and then it runs as a test. Only columns, counts and errors come
 * back, never rows.
 */
@Injectable()
export class WorkflowChatService {
  private readonly logger = new Logger(WorkflowChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly who: WorkflowIdentityService,
    private readonly runs: WorkflowRunsService,
    private readonly catalog: QueryCatalogService,
  ) {}

  async check(
    page: ChatPage,
    proposal: AssistantWorkflowAction,
    {
      onTest,
      signal,
    }: {
      /** Wraps the test run, so the page sees it going on. */
      onTest: <T extends { ok: boolean }>(work: () => Promise<T>) => Promise<T>;
      signal: AbortSignal;
    },
  ): Promise<ChatCheck> {
    const workflow = page.workflowId
      ? await this.prisma.workflow.findUnique({
          where: { id: page.workflowId },
        })
      : null;
    if (!workflow || workflow.ownerSub !== this.who.callerSub()) {
      return {
        problems: ['Only the owner of this workflow can change it.'],
      };
    }
    const variables = workflow.variables as Record<string, string>;
    const secrets = Object.keys(workflow.secrets as object);

    const problems: string[] = [];
    const resolved = await this.resolve(page, proposal, problems);
    let definition: WorkflowDefinition;
    try {
      definition = workflowDefinition({
        cells: resolved.cells ?? page.cells,
        inputs: resolved.inputs ?? page.inputs,
        outputs: resolved.outputs ?? page.outputs,
        packages: resolved.packages ?? page.packages,
        variables,
        engineSourceId:
          page.engineSourceId === undefined
            ? workflow.engineSourceId
            : page.engineSourceId,
        storagePlaceId: workflow.storagePlaceId,
      });
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      return { problems: [...problems, error.message] };
    }
    problems.push(
      ...staticProblems(definition, {
        variables: Object.keys(variables),
        secrets,
      }),
    );
    const tables = resolved.inputs?.every((entry) => entry.assetId) ?? true;
    const failed = (found: string[]): ChatCheck => ({
      problems: found,
      ...(tables ? { action: resolved } : {}),
    });
    if (problems.length) return failed(problems);

    const answer = (check: AssistantWorkflowCheck): ChatCheck => ({
      problems: [],
      action: { ...resolved, check },
    });
    if (
      !page.mayUseSecrets &&
      (secrets.length || Object.keys(variables).length)
    )
      return answer({
        status: 'skipped',
        note: 'This workflow has variables or secrets, and the chat may only run code that holds them when you allow it.',
      });
    if (
      !definition.cells.some(
        (cell) => cell.type === 'code' && withoutComments(cell.source).trim(),
      )
    )
      return answer({
        status: 'skipped',
        note: 'There is no code to run yet.',
      });

    let run: WorkflowRun;
    try {
      run = await this.runs.start(workflow, {
        kind: 'TEST',
        triggeredBy: userRef(workflow.ownerSub),
        draft: definition,
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        return answer({
          status: 'skipped',
          note: 'Another test of this workflow was running.',
        });
      }
      if (error instanceof BadRequestException) {
        return failed([error.message]);
      }
      throw error;
    }
    const ended = await onTest(async () => {
      const last = await this.end(run, signal);
      return { ok: last?.status === 'SUCCESS', last };
    });
    if (!ended.last) {
      return answer({
        status: 'skipped',
        note: 'The test did not end within 8 minutes and was stopped.',
      });
    }
    const { status, result } = ended.last;
    if (status === 'SUCCESS') {
      return answer({ status: 'passed', outputs: writtenBy(result) });
    }
    const error = ended.last.error as unknown as RunError | null;
    if (!error || NOT_THE_CODE.has(error.code)) {
      return answer({
        status: 'skipped',
        note: error?.message ?? 'The test was stopped.',
      });
    }
    return failed([
      [
        error.cellId ? `In cell "${error.cellId}"` : '',
        error.line ? `line ${error.line}` : '',
      ]
        .filter(Boolean)
        .join(', ')
        .concat(error.cellId || error.line ? ': ' : '')
        .concat(`${error.code}: ${error.message}`)
        .slice(0, 4000),
    ]);
  }

  /** Wait for a test to end; null when it took too long and was stopped. */
  private async end(
    run: WorkflowRun,
    signal: AbortSignal,
  ): Promise<WorkflowRun | null> {
    const deadline = Date.now() + TEST_WAIT_MS;
    for (;;) {
      const now = await this.prisma.workflowRun.findUnique({
        where: { id: run.id },
      });
      if (!now) return null;
      if (['SUCCESS', 'ERROR', 'CANCELLED'].includes(now.status)) return now;
      if (signal.aborted || Date.now() > deadline) {
        await this.runs
          .cancel(now)
          .catch((error: unknown) =>
            this.logger.warn(`Test ${run.id}: ${String(error)}`),
          );
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  /** The proposal with real tables behind its names, and unchanged cells filled in. */
  async resolve(
    page: Pick<ChatPage, 'cells' | 'outputs'>,
    proposal: AssistantWorkflowAction,
    problems: string[],
  ): Promise<AssistantWorkflowAction> {
    const { cells, inputs, outputs, check: _never, ...rest } = proposal;
    const resolved: AssistantWorkflowAction = { ...rest };
    if (outputs) {
      // Left out by the model: the columns asked for before still stand.
      const before = new Map(
        (Array.isArray(page.outputs)
          ? (page.outputs as WorkflowOutput[])
          : []
        ).map((output) => [output?.name, output]),
      );
      resolved.outputs = outputs.map((output) => {
        const columns = before.get(output.name)?.columns;
        return { ...(columns ? { columns } : {}), ...output };
      });
    }
    if (cells) {
      const before = new Map(
        (Array.isArray(page.cells) ? (page.cells as WorkflowCell[]) : []).map(
          (cell) => [cell?.id, cell],
        ),
      );
      resolved.cells = cells.map((cell) => {
        const old = before.get(cell.id ?? '');
        if (cell.source === undefined && !old) {
          problems.push(
            `Cell "${cell.id ?? ''}" has no source and is not on the page.`,
          );
        }
        return {
          id: cell.id ?? `c${randomBytes(4).toString('hex')}`,
          type: cell.type ?? old?.type ?? 'code',
          source: cell.source ?? old?.source ?? '',
        };
      });
    }
    if (inputs) {
      // As the workflow will read them: a table whose columns cannot be
      // masked is closed to it, also when the person reads it in clear.
      const catalog = await this.catalog.catalog(
        workflowPrincipal(await this.catalog.requestPrincipal()),
      );
      const tables = catalog.sources.flatMap((source) => source.tables);
      resolved.inputs = inputs.map(({ name, table }) => {
        const wanted = table.trim().replace(/"/g, '').toLowerCase();
        const found = tables.find((t) => t.sqlName.toLowerCase() === wanted);
        if (!found) {
          const last = wanted.split('.').at(-1) ?? wanted;
          const near = tables
            .filter((t) => t.canQuery && t.sqlName.toLowerCase().includes(last))
            .slice(0, 5)
            .map((t) => t.sqlName);
          problems.push(
            `Input "${name}": there is no table "${table}".${near.length ? ` Did you mean ${near.join(' or ')}?` : ' Look it up with list_queryable_tables.'}`,
          );
        } else if (!found.canQuery) {
          problems.push(
            `Input "${name}": the person may not query ${found.sqlName}. ${found.reason ?? ''} Say so instead of using it.`,
          );
        }
        return {
          name,
          table: found?.sqlName ?? table,
          ...(found ? { assetId: found.assetId } : {}),
        };
      });
    }
    return resolved;
  }
}

/** Names, types and counts of what a test would have written. */
export function writtenBy(result: unknown): AssistantWorkflowCheck['outputs'] {
  const outputs = (result as { result?: { outputs?: unknown } } | null)?.result
    ?.outputs;
  return (Array.isArray(outputs) ? outputs : []).map((entry) => {
    const output = entry as {
      name: string;
      rowCount?: number;
      columns?: { name: string; type: string }[];
    };
    return {
      name: output.name,
      rowCount: output.rowCount ?? 0,
      columns: (output.columns ?? []).slice(0, 200),
    };
  });
}
