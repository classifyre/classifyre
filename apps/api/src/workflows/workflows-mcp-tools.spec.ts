import type { z } from 'zod';
import { MAX_WAIT_SECONDS } from './workflow-agent.service';
import {
  WORKFLOW_CHANGE_TOOLS,
  WORKFLOW_MCP_TOOL_NAMES,
} from './workflow-mcp-names';
import { registerWorkflowMcpTools, workflowGuide } from './workflows-mcp-tools';

const WF = '6b0f1a4e-5f8e-4c43-9d57-0f1f4c1e2a33';
const RUN = '0d6a3c52-9b0e-4a0b-8f0e-2f6f8f0b7c11';

interface Tool {
  config: {
    description: string;
    inputSchema: z.ZodTypeAny;
    annotations: { readOnlyHint: boolean; destructiveHint?: boolean };
  };
  handler: (args: unknown) => Promise<{ content: { text: string }[] }>;
}

function setup({
  agent = true,
  requirePerson = () => undefined,
}: { agent?: boolean; requirePerson?: () => void } = {}) {
  const service = Object.fromEntries(
    [
      'list',
      'read',
      'create',
      'update',
      'start',
      'run',
      'runs',
      'cancel',
      'versions',
      'version',
      'restore',
    ].map((method) => [method, jest.fn(() => Promise.resolve({ method }))]),
  );
  const tools = new Map<string, Tool>();
  registerWorkflowMcpTools(
    {
      registerTool: (name: string, config: unknown, handler: unknown) =>
        tools.set(name, { config, handler } as Tool),
    },
    agent ? (service as never) : undefined,
    requirePerson,
  );
  /** As the MCP server calls it: the input is checked first. */
  const call = async (name: string, input: unknown) => {
    const { config, handler } = tools.get(name)!;
    const { content } = await handler(config.inputSchema.parse(input));
    return content[0].text;
  };
  return { service, tools, call };
}

/** The smallest input each tool takes, and what it asks of the service. */
const CALLS: Record<string, [object, string, unknown[]]> = {
  list_workflows: [{}, 'list', []],
  get_workflow: [{ workflowId: WF }, 'read', [WF]],
  list_workflow_runs: [{ workflowId: WF }, 'runs', [WF]],
  get_workflow_run: [
    { workflowId: WF, runId: RUN, waitSeconds: 5 },
    'run',
    [WF, RUN, 5],
  ],
  list_workflow_versions: [{ workflowId: WF }, 'versions', [WF]],
  get_workflow_version: [{ workflowId: WF, version: 2 }, 'version', [WF, 2]],
  create_workflow: [{ name: 'Totals' }, 'create', ['Totals', undefined]],
  update_workflow: [
    { workflowId: WF, revision: 3, note: ' why ' },
    'update',
    [{ workflowId: WF, revision: 3, note: 'why' }],
  ],
  test_workflow: [
    { workflowId: WF },
    'start',
    [WF, 'TEST', { workflowId: WF }],
  ],
  run_workflow: [{ workflowId: WF }, 'start', [WF, 'RUN', { workflowId: WF }]],
  cancel_workflow_run: [{ workflowId: WF, runId: RUN }, 'cancel', [WF, RUN]],
  restore_workflow_version: [
    { workflowId: WF, version: 1, revision: 3 },
    'restore',
    [WF, 1, 3],
  ],
};

describe('the workflow tools over MCP', () => {
  it('registers what the catalog names, and marks what changes something', () => {
    const { tools } = setup();
    expect([...tools.keys()].sort()).toEqual(
      [...WORKFLOW_MCP_TOOL_NAMES].sort(),
    );
    const changing = [...tools]
      .filter(([, tool]) => !tool.config.annotations.readOnlyHint)
      .map(([name]) => name);
    // Automated agents are refused exactly these.
    expect(changing.sort()).toEqual([...WORKFLOW_CHANGE_TOOLS].sort());
    // It replaces what readers see.
    expect(tools.get('run_workflow')!.config.annotations.destructiveHint).toBe(
      true,
    );
  });

  it.each(Object.entries(CALLS))(
    '%s asks the service and answers in JSON',
    async (name, [input, method, args]) => {
      const { service, call } = setup();
      expect(JSON.parse(await call(name, input))).toEqual({ method });
      expect(service[method]).toHaveBeenCalledWith(...args);
    },
  );

  it.each(Object.entries(CALLS))(
    '%s refuses an input it does not know',
    async (name, [input, method]) => {
      const { service, call } = setup();
      await expect(call(name, { ...input, secrets: {} })).rejects.toThrow();
      expect(service[method]).not.toHaveBeenCalled();
    },
  );

  it('runs up to one cell when it is named', async () => {
    const { service, call } = setup();
    await call('test_workflow', { workflowId: WF, cellId: 'main' });
    expect(service.start).toHaveBeenCalledWith(
      WF,
      'CELL',
      expect.objectContaining({ cellId: 'main' }),
    );
  });

  it('asks for a note, and waits no longer than clients do', async () => {
    const { call } = setup();
    await expect(
      call('update_workflow', { workflowId: WF, revision: 3, note: ' ' }),
    ).rejects.toThrow();
    await expect(
      call('test_workflow', {
        workflowId: WF,
        waitSeconds: MAX_WAIT_SECONDS + 1,
      }),
    ).rejects.toThrow();
  });

  it('answers nobody but a person', async () => {
    const { service, call } = setup({
      requirePerson: () => {
        throw new Error('no person');
      },
    });
    for (const [name, [input, method]] of Object.entries(CALLS)) {
      await expect(call(name, input)).rejects.toThrow('no person');
      expect(service[method]).not.toHaveBeenCalled();
    }
  });

  it('says so where there are no workflows', async () => {
    await expect(
      setup({ agent: false }).call('list_workflows', {}),
    ).rejects.toThrow('not available');
  });

  it('gives the guide as text, with the functions the code can call', async () => {
    const text = await setup().call('get_workflow_guide', {});
    expect(text).toBe(workflowGuide());
    expect(text).toContain('ctx.read');
    expect(text).toContain('ctx.write');
    // What it sends an agent to has to exist.
    const named = text.match(/\b[a-z]+(?:_[a-z]+)*_workflow(?:_[a-z]+)*\b/g)!;
    const known: readonly string[] = WORKFLOW_MCP_TOOL_NAMES;
    expect(named.filter((name) => !known.includes(name))).toEqual([]);
  });
});
