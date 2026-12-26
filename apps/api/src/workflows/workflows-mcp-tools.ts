import { VISUAL_QUERY_RESULT_TYPES } from '@workspace/schemas/visual-query';
import { z } from 'zod';
import type { WorkflowAgentService } from './workflow-agent.service';
import { MAX_WAIT_SECONDS } from './workflow-agent.service';
import { sdkReference } from './workflow-chat.service';
import type { WORKFLOW_MCP_TOOL_NAMES } from './workflow-mcp-names';

interface WorkflowsMcpServer {
  registerTool(
    name: string,
    config: {
      title: string;
      description: string;
      inputSchema?: z.ZodTypeAny;
      annotations: {
        readOnlyHint: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
      };
    },
    handler: (args: never) => Promise<unknown>,
  ): unknown;
}

/** What an agent has to know before it writes a line, from the code that runs. */
export function workflowGuide(): string {
  return [
    '# Building a workflow',
    'A workflow is a Python notebook that reads governed tables and writes new ones. Cells run top to bottom in one fresh process, as the owner, who is the person you act for. It reads declared inputs by name and writes declared outputs by name. A run checks each output for personal data and then publishes it as a table others can be given access to.',
    '',
    '## How to work',
    '1. Read: get_workflow gives the cells, the inputs with their real columns, and the revision. The person may be editing too, so read again when you are told the revision moved.',
    '2. Find tables with list_queryable_tables or suggest_data_product_inputs, and look at values with query_data. Never guess a table or a column.',
    '3. Change: update_workflow, with one note saying what and why. Send everything a change needs together: code that reads a new table with that input, code that writes a new table with that output. Cells are the complete list in order; for a cell that stays as it is send only its id.',
    '4. Test: test_workflow runs it with at most 1,000 rows per input and stores nothing. Read the error and what was printed, correct, and test again until it passes.',
    '5. Publish with run_workflow only when the person asked for the result, not only for the code: readers see it afterwards.',
    '',
    '## Rules',
    '- Masked columns always arrive masked here. A hashed column can be joined, counted and grouped on; a redacted one cannot. Never try to get around a mask.',
    '- You cannot set variables, secrets or the schedule. Ask the person to do it under Settings. Never write a password or key into the code.',
    '- Filter, join and aggregate in ctx.sql, next to the data; use Python for what SQL cannot do. One step per cell, a markdown cell where the reason is not obvious.',
    '- Give outputs short snake_case names and a description that says what one row is.',
    '- Every update is kept as a version with your note. restore_workflow_version puts an earlier one back, without its variables.',
    '',
    sdkReference(),
  ].join('\n');
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const workflowId = z.string().uuid().describe('Id of the workflow');
const runId = z.string().uuid().describe('Id of the run');
const waitSeconds = z
  .number()
  .int()
  .min(0)
  .max(MAX_WAIT_SECONDS)
  .optional()
  .describe(
    `How long to wait for it to end (at most ${MAX_WAIT_SECONDS}, the default when it starts). Starting takes up to a minute.`,
  );
const cell = z.strictObject({
  id: z
    .string()
    .max(64)
    .optional()
    .describe('Keep the id of an existing cell; omit it for a new one'),
  type: z.enum(['code', 'markdown']).optional(),
  source: z
    .string()
    .optional()
    .describe('Omit it to leave an existing cell as it is'),
});

/** The `workflows` tool group (docs/prd/WF-workflows.md §6b). */
export function registerWorkflowMcpTools(
  server: WorkflowsMcpServer,
  agent: WorkflowAgentService | undefined,
  requirePerson: () => void,
): void {
  const tool = <T extends z.ZodTypeAny>(
    name: (typeof WORKFLOW_MCP_TOOL_NAMES)[number],
    config: Omit<
      Parameters<WorkflowsMcpServer['registerTool']>[1],
      'inputSchema'
    > & { input: T },
    work: (service: WorkflowAgentService, args: z.infer<T>) => unknown,
  ) => {
    const { input, ...rest } = config;
    server.registerTool(name, { ...rest, inputSchema: input }, async (args) => {
      requirePerson();
      if (!agent) throw new Error('Workflows are not available.');
      const answer = await work(agent, args);
      return {
        content: [
          {
            type: 'text',
            text:
              typeof answer === 'string'
                ? answer
                : JSON.stringify(answer, null, 2),
          },
        ],
      };
    });
  };

  tool(
    'get_workflow_guide',
    {
      title: 'Get Workflow Guide',
      description:
        'Read this once before you write or change a workflow: how to work on one, its rules, and every function its Python code can call.',
      input: z.strictObject({}),
      annotations: READ,
    },
    () => workflowGuide(),
  );
  tool(
    'list_workflows',
    {
      title: 'List Workflows',
      description:
        'The workflows of the workspace: Python notebooks that read governed tables and build new ones, with what they build and how their last run ended.',
      input: z.strictObject({}),
      annotations: READ,
    },
    (service) => service.list(),
  );
  tool(
    'get_workflow',
    {
      title: 'Get Workflow',
      description:
        'One workflow as it is now: its cells, its inputs with their columns and masks, outputs, packages, the names of its variables and secrets, and the revision to give update_workflow.',
      input: z.strictObject({ workflowId }),
      annotations: READ,
    },
    (service, args) => service.read(args.workflowId),
  );
  tool(
    'create_workflow',
    {
      title: 'Create Workflow',
      description:
        'Create an empty workflow that belongs to the person you act for. Then fill it with update_workflow. Read get_workflow_guide first.',
      input: z.strictObject({
        name: z.string().min(1).max(100),
        description: z.string().max(2000).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (service, args) => service.create(args.name, args.description),
  );
  tool(
    'update_workflow',
    {
      title: 'Update Workflow',
      description:
        'Change a workflow and save it as a new version. Give only what changes, but give each list whole: cells in their order (only the id for one that stays as it is), all inputs, all outputs, all packages. Names are checked against the code and the tables first; when something is wrong nothing is saved and you are told what. The person sees the change on their page at once.',
      input: z.strictObject({
        workflowId,
        revision: z
          .number()
          .int()
          .describe('The revision you read; refused when it moved since'),
        note: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .describe(
            'What you changed and why, in one sentence. It is shown in the version list.',
          ),
        name: z.string().min(1).max(100).optional(),
        description: z.string().max(2000).optional(),
        cells: z.array(cell).min(1).max(200).optional(),
        inputs: z
          .array(
            z.strictObject({
              name: z.string().describe('What the code calls it in ctx.read'),
              table: z.string().describe('sqlName from list_queryable_tables'),
            }),
          )
          .max(20)
          .optional(),
        outputs: z
          .array(
            z.strictObject({
              name: z.string().describe('What the code calls it in ctx.write'),
              description: z.string().max(1000).optional(),
              columns: z
                .array(
                  z.strictObject({
                    name: z.string(),
                    type: z.enum(VISUAL_QUERY_RESULT_TYPES).optional(),
                    description: z.string().max(2000).optional(),
                  }),
                )
                .max(200)
                .optional()
                .describe(
                  'The columns it must have. A run that misses one or returns another type fails before it is published. Left out, it keeps those it has; [] removes them.',
                ),
            }),
          )
          .max(10)
          .optional(),
        packages: z.array(z.string()).max(50).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (service, args) => service.update(args),
  );
  tool(
    'test_workflow',
    {
      title: 'Test Workflow',
      description:
        'Run the saved workflow with at most 1,000 rows per input and store nothing. Answers with the error or with the columns and rows it would have written, and what each cell printed. With cellId it runs only up to that cell. The code is real: it can call outside services.',
      input: z.strictObject({
        workflowId,
        cellId: z.string().max(64).optional(),
        waitSeconds,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (service, args) =>
      service.start(args.workflowId, args.cellId ? 'CELL' : 'TEST', args),
  );
  tool(
    'run_workflow',
    {
      title: 'Run Workflow',
      description:
        'Run the saved workflow on all rows, check its results for personal data and publish them, replacing the last result for everyone who reads it. Test it first, and only run it when the person wants the result.',
      input: z.strictObject({ workflowId, waitSeconds }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      },
    },
    (service, args) => service.start(args.workflowId, 'RUN', args),
  );
  tool(
    'get_workflow_run',
    {
      title: 'Get Workflow Run',
      description:
        'How a run or test is going or ended: status, error, what each cell printed and what it wrote. With waitSeconds it waits for the end.',
      input: z.strictObject({ workflowId, runId, waitSeconds }),
      annotations: { ...READ, idempotentHint: false },
    },
    (service, args) =>
      service.run(args.workflowId, args.runId, args.waitSeconds),
  );
  tool(
    'list_workflow_runs',
    {
      title: 'List Workflow Runs',
      description: 'The last 20 runs of a workflow, newest first. No tests.',
      input: z.strictObject({ workflowId }),
      annotations: READ,
    },
    (service, args) => service.runs(args.workflowId),
  );
  tool(
    'cancel_workflow_run',
    {
      title: 'Cancel Workflow Run',
      description: 'Stop a run or test that is going on.',
      input: z.strictObject({ workflowId, runId }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (service, args) => service.cancel(args.workflowId, args.runId),
  );
  tool(
    'list_workflow_versions',
    {
      title: 'List Workflow Versions',
      description:
        'The last 50 saved versions of a workflow, newest first: who saved each, when, what changed and the note.',
      input: z.strictObject({ workflowId }),
      annotations: READ,
    },
    (service, args) => service.versions(args.workflowId),
  );
  tool(
    'get_workflow_version',
    {
      title: 'Get Workflow Version',
      description:
        'The complete workflow as it was at one version, and as it was at the version before, to compare.',
      input: z.strictObject({
        workflowId,
        version: z.number().int().min(1).describe('Its revision'),
      }),
      annotations: READ,
    },
    (service, args) => service.version(args.workflowId, args.version),
  );
  tool(
    'restore_workflow_version',
    {
      title: 'Restore Workflow Version',
      description:
        'Put an earlier version back, saved as a new version, so nothing is lost. Its variables, secrets and schedule stay as they are now.',
      input: z.strictObject({
        workflowId,
        version: z.number().int().min(1).describe('The version to put back'),
        revision: z.number().int().describe('The revision it is at now'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (service, args) =>
      service.restore(args.workflowId, args.version, args.revision),
  );
}
