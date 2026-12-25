import { McpServerFactoryService } from './mcp-server.factory';

const WF = '6b0f1a4e-5f8e-4c43-9d57-0f1f4c1e2a33';

type Handler = (...params: unknown[]) => Promise<unknown>;

/** A server whose tools answer `result` instead of doing their work. */
function setup(result: unknown = { content: [] }) {
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const factory = Object.create(McpServerFactoryService.prototype) as Record<
    string,
    unknown
  > & {
    createServer: () => unknown;
    recordCalls: (server: unknown, audit: unknown) => void;
  };
  Object.assign(factory, { mcpToolExecutor: {} });
  const server = factory.createServer() as {
    _registeredTools: Record<string, { handler: Handler }>;
  };
  const tools = server._registeredTools;
  for (const tool of Object.values(tools)) {
    tool.handler = () => Promise.resolve(result);
  }
  factory.recordCalls(server, audit);
  return {
    audit,
    call: (name: string, args: unknown) => tools[name].handler(args, {}),
  };
}

describe('MCP calls in the activity log', () => {
  it('records what an agent reads of a workflow, not only what it changes', async () => {
    const { audit, call } = setup();
    await call('get_workflow', { workflowId: WF });
    await call('update_workflow', { workflowId: WF, revision: 1, note: 'x' });
    expect(audit.record.mock.calls).toEqual([
      [
        expect.objectContaining({
          operation: 'get_workflow',
          capability: 'workflow.view',
          entityType: 'workflows',
          entityId: WF,
          fields: ['workflowId'],
        }),
      ],
      [
        expect.objectContaining({
          operation: 'update_workflow',
          capability: 'workflow.manage',
          entityId: WF,
        }),
      ],
    ]);
  });

  it('leaves out other reads, and calls that failed', async () => {
    const reads = setup();
    await reads.call('list_inquiries', {});
    expect(reads.audit.record).not.toHaveBeenCalled();

    const failed = setup({ isError: true, content: [] });
    await failed.call('update_workflow', { workflowId: WF });
    expect(failed.audit.record).not.toHaveBeenCalled();
  });
});
