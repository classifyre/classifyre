import { ClsServiceManager } from 'nestjs-cls';
import { McpServerFactoryService } from './mcp-server.factory';
import { MCP_CAPABILITY_GROUPS } from './mcp-catalog';
import { CLS_CAPABILITIES } from './identity/iam-access-policy';

type RegisteredTool = {
  description?: string;
  enabled?: boolean;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
};

const CODE_SCHEMA = {
  type: 'CODE_DETECTOR',
  notebook: {
    cells: [
      { id: 'c', type: 'code', source: 'def detect(asset):\n    pass\n' },
    ],
  },
};

/**
 * A code detector is Python that runs in every scan it is attached to, so
 * writing one over MCP needs code.author, not only detector.manage -- and an
 * agent choosing an engine must be told when to pick it.
 */
describe('McpServerFactoryService code detectors (CODE_DETECTOR)', () => {
  const mcpToolExecutor = {
    createCustomDetector: jest.fn().mockResolvedValue({ id: 'd1' }),
  };
  const customDetectorsService = {
    update: jest.fn().mockResolvedValue({ id: 'd1' }),
    getById: jest.fn().mockResolvedValue({
      id: 'd1',
      pipelineSchema: {
        ...CODE_SCHEMA,
        notebook: { ...CODE_SCHEMA.notebook, revision: 4 },
      },
    }),
  };
  const notebookExecutionService = {
    createForDetector: jest.fn().mockResolvedValue({ id: 'e1' }),
    toDto: jest.fn((execution: unknown) => execution),
  };

  /** Runs a tool handler as a caller holding `capabilities` (null: unlimited). */
  function as(capabilities: string[] | null) {
    return <T>(fn: () => Promise<T>): Promise<T> => {
      const cls = ClsServiceManager.getClsService();
      return cls.run(() => {
        if (capabilities) cls.set(CLS_CAPABILITIES, new Set(capabilities));
        return fn();
      });
    };
  }
  const detectorOnly = as(['detector.view', 'detector.manage']);

  function tools() {
    jest.clearAllMocks();
    const factory = Object.create(
      McpServerFactoryService.prototype,
    ) as McpServerFactoryService & Record<string, unknown>;
    Object.assign(factory, {
      mcpToolExecutor,
      customDetectorsService,
      notebookExecutionService,
    });
    const server = factory.createServer();
    return (
      server as unknown as { _registeredTools: Record<string, RegisteredTool> }
    )._registeredTools;
  }

  it('refuses to create a code detector without code.author', async () => {
    const registered = tools();
    await expect(
      detectorOnly(() =>
        registered.create_custom_detector.handler({
          name: 'rule',
          pipeline_schema: CODE_SCHEMA,
        }),
      ),
    ).rejects.toThrow(/code\.author/);
    expect(mcpToolExecutor.createCustomDetector).not.toHaveBeenCalled();
  });

  it('refuses a metadata-only update of a code detector without code.author', async () => {
    const registered = tools();
    await expect(
      detectorOnly(() =>
        registered.update_custom_detector.handler({
          id: 'd1',
          name: 'renamed',
        }),
      ),
    ).rejects.toThrow(/code\.author/);
    expect(customDetectorsService.update).not.toHaveBeenCalled();
  });

  it('refuses to delete a code detector without code.author', async () => {
    const registered = tools();
    // delete is registered on the executor-mocked factory; reach through the
    // compat server registry like the other tools.
    await expect(
      detectorOnly(() =>
        registered.delete_custom_detector.handler({ id: 'd1' }),
      ),
    ).rejects.toThrow(/code\.author/);
  });

  it('lets a detector manager rename a regex detector', async () => {
    const registered = tools();
    customDetectorsService.getById.mockResolvedValueOnce({
      id: 'd9',
      pipelineSchema: { type: 'REGEX', patterns: { a: { pattern: 'x' } } },
    });
    await detectorOnly(() =>
      registered.update_custom_detector.handler({
        id: 'd9',
        name: 'renamed',
      }),
    );
    expect(customDetectorsService.update).toHaveBeenCalled();
  });
  it('still lets a detector manager create a regex detector', async () => {
    const registered = tools();
    await detectorOnly(() =>
      registered.create_custom_detector.handler({
        name: 'ids',
        pipeline_schema: { type: 'REGEX', patterns: { a: { pattern: 'x' } } },
      }),
    );
    expect(mcpToolExecutor.createCustomDetector).toHaveBeenCalled();
  });

  it('allows it with code.author, and for callers acting for nobody', async () => {
    const registered = tools();
    for (const caller of [as(['detector.manage', 'code.author']), as(null)]) {
      await caller(() =>
        registered.create_custom_detector.handler({
          name: 'rule',
          pipeline_schema: CODE_SCHEMA,
        }),
      );
      await caller(() =>
        registered.update_custom_detector.handler({
          id: 'd1',
          pipeline_schema: CODE_SCHEMA,
        }),
      );
    }
    expect(mcpToolExecutor.createCustomDetector).toHaveBeenCalledTimes(2);
  });

  it('guides the engine choice where the agent chooses', () => {
    const description = tools().create_custom_detector.description ?? '';
    expect(description).toContain('CODE_DETECTOR');
    expect(description).toContain('Choose it when');
    expect(description).toContain('preview_detect');
  });

  it("runs a preview at the detector's current revision", async () => {
    const registered = tools();
    await registered.run_custom_detector_notebook.handler({
      detectorId: 'd1',
      mode: 'preview_detect',
      sourceId: 's1',
    });
    expect(notebookExecutionService.createForDetector).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({
        revision: 4,
        mode: 'preview_detect',
        sourceId: 's1',
      }),
      'mcp',
    );
  });

  it('files the new tools under custom_source_code', () => {
    const group = MCP_CAPABILITY_GROUPS.find(
      (g) => g.id === 'custom_source_code',
    );
    for (const name of [
      'run_custom_detector_notebook',
      'list_custom_detector_files',
      'upload_custom_detector_file',
      'delete_custom_detector_file',
    ]) {
      expect(group?.toolNames).toContain(name);
    }
  });
});
