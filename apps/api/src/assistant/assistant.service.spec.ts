import { Test, TestingModule } from '@nestjs/testing';
import type { AssistantStreamEvent } from '@workspace/schemas/assistant';
import { AiClientService } from '../ai';
import { ProductSemanticsService } from '../data-products/product-semantics.service';
import { WorkflowChatService } from '../workflows/workflow-chat.service';
import { AssistantMcpService } from './assistant-mcp.service';
import {
  AssistantService,
  AssistantStoppedError,
  buildSystemPrompt,
  nextSteps,
} from './assistant.service';
import { summarizeSchemaForPrompt } from './schema-summary';
import { assistantSurfaces, stepDetail } from './surfaces';

const tool = (name: string, readOnly = true) => ({
  name,
  description: `${name} tool`,
  inputSchema: { type: 'object', properties: {} },
  readOnly,
  destructive: false,
});

describe('summarizeSchemaForPrompt', () => {
  it('flattens nested objects, enums and required fields', () => {
    const summary = summarizeSchemaForPrompt({
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: ['a', 'b'] },
        nested: { type: 'object', properties: { depth: { type: 'number' } } },
      },
    });
    expect(summary).toContain('name');
    expect(summary).toContain('(required)');
    expect(summary).toContain('nested.depth');
  });

  it('returns an empty string when there is no schema', () => {
    expect(summarizeSchemaForPrompt(null)).toBe('');
    expect(summarizeSchemaForPrompt({})).toBe('');
  });
});

describe('stepDetail', () => {
  it('names what a step looks at, never the SQL', () => {
    expect(stepDetail({ search: '  revenue   by region ' })).toBe(
      'revenue by region',
    );
    expect(stepDetail({ sql: 'SELECT secret FROM t' })).toBeUndefined();
  });
});

describe('nextSteps', () => {
  it('keeps up to three readable next steps, and reads their kind', () => {
    expect(
      nextSteps([
        { label: 'Which tables  have orders?', kind: 'question' },
        { label: 'Add a filter on region', kind: 'change' },
        'Explain this query?',
        { label: 'add a filter on region', kind: 'change' },
        { nope: true },
        { label: 'Sort by revenue', kind: 'change' },
      ]),
    ).toEqual([
      { label: 'Which tables have orders?', kind: 'question' },
      { label: 'Add a filter on region', kind: 'change' },
      { label: 'Explain this query?', kind: 'question' },
    ]);
  });
});

describe('AssistantService', () => {
  const catalog = [
    tool('suggest_data_product_inputs'),
    tool('preview_data_product_port'),
    tool('search_sources'),
    tool('lookup_glossary', false),
  ];

  let service: AssistantService;
  let completeJson: jest.Mock;
  let callTool: jest.Mock;
  let checkCode: jest.Mock;
  let tryProposal: jest.Mock;
  let events: AssistantStreamEvent[];

  const draft = {
    surface: 'data-product' as const,
    entityId: null,
    title: 'New Data Product',
    values: { name: '', sql: '' },
    validation: { missingFields: ['name'], errors: [] },
    metadata: {},
  };
  /** Everything the model was told, in one string. */
  const said = () =>
    (completeJson.mock.calls[0][0] as { content: string }[])
      .map((message) => message.content)
      .join('\n');
  const ask = (content: string, signal?: AbortSignal) =>
    service.respond(
      { messages: [{ role: 'user', content }], context: draft },
      { emit: (event) => events.push(event), signal },
    );

  beforeEach(async () => {
    completeJson = jest.fn();
    callTool = jest.fn();
    checkCode = jest.fn();
    tryProposal = jest.fn();
    events = [];
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssistantService,
        { provide: AiClientService, useValue: { completeJson } },
        { provide: WorkflowChatService, useValue: { check: checkCode } },
        { provide: ProductSemanticsService, useValue: { tryProposal } },
        {
          provide: AssistantMcpService,
          useValue: {
            listTools: jest.fn().mockResolvedValue(catalog),
            callTool,
          },
        },
      ],
    }).compile();
    service = module.get(AssistantService);
  });

  it('streams each read step before the reply', async () => {
    completeJson
      .mockResolvedValueOnce({
        content: {
          toolCalls: [
            { tool: 'suggest_data_product_inputs', input: { query: 'orders' } },
          ],
        },
        raw: '{}',
      })
      .mockResolvedValueOnce({
        content: { reply: 'orders has what you need.' },
        raw: '{}',
      });
    callTool.mockResolvedValue({ ok: true, result: { tables: [] } });

    const response = await ask('orders per customer');

    expect(events).toEqual([
      {
        type: 'step',
        id: 's1',
        tool: 'suggest_data_product_inputs',
        detail: 'orders',
      },
      { type: 'step_done', id: 's1', ok: true },
    ]);
    expect(response).toEqual({
      reply: 'orders has what you need.',
      actions: [],
      suggestions: [],
      toolCalls: [
        expect.objectContaining({
          name: 'suggest_data_product_inputs',
          status: 'success',
        }),
      ],
    });
  });

  describe('beside a workflow', () => {
    const cells = [{ type: 'code' as const, source: 'ctx.read("x")' }];
    const propose = (source = 'ctx.read("x")') => ({
      content: {
        reply: 'Here it is.',
        uiActions: [
          {
            type: 'set_workflow',
            cells: [{ type: 'code', source }],
            check: { status: 'passed' },
          },
        ],
      },
      raw: '{}',
    });
    const askWorkflow = () =>
      service.respond(
        {
          messages: [{ role: 'user', content: 'count them' }],
          context: {
            ...draft,
            surface: 'workflow',
            entityId: 'w1',
            values: { cells, inputs: [], outputs: [], packages: [] },
          },
        },
        { emit: (event) => events.push(event) },
      );

    it('sends the model its mistake and shows only the corrected code', async () => {
      completeJson
        .mockResolvedValueOnce(propose())
        .mockResolvedValueOnce(propose('ctx.read("orders")'));
      checkCode
        .mockResolvedValueOnce({ problems: ['no input has that name'] })
        .mockImplementationOnce((_page, action: object) =>
          Promise.resolve({
            problems: [],
            action: { ...action, check: { status: 'passed', outputs: [] } },
          }),
        );

      const response = await askWorkflow();

      expect(said()).toContain('no input has that name');
      expect(response.actions).toEqual([
        {
          type: 'set_workflow',
          cells: [{ type: 'code', source: 'ctx.read("orders")' }],
          check: { status: 'passed', outputs: [] },
        },
      ]);
    });

    it('asks for the words that belong to a change without any', async () => {
      const silent = propose();
      silent.content.reply = '';
      completeJson.mockResolvedValueOnce(silent).mockResolvedValueOnce({
        content: { reply: 'Only completed orders.' },
        raw: '{}',
      });
      checkCode.mockImplementation((_page, action: object) =>
        Promise.resolve({ problems: [], action }),
      );

      const response = await askWorkflow();
      expect(response.reply).toBe('Only completed orders.');
      expect(response.actions).toHaveLength(1);
      expect(checkCode).toHaveBeenCalledTimes(1);
    });

    it('keeps the tested proposal when the words for it cannot be had', async () => {
      completeJson
        .mockReset()
        .mockResolvedValueOnce({
          content: { uiActions: propose().content.uiActions },
          raw: '{}',
        })
        .mockRejectedValueOnce(new Error('timeout'));
      checkCode.mockImplementation((_page, action: object) =>
        Promise.resolve({ problems: [], action }),
      );

      const response = await askWorkflow();
      expect(response.actions).toHaveLength(1);
      expect(response.reply).toContain('change the workflow');
    });

    it('never takes the word of the model for a test that passed', async () => {
      completeJson.mockResolvedValue(propose());
      checkCode.mockImplementation((_page, action: object) =>
        Promise.resolve({ problems: ['KeyError'], action }),
      );

      const response = await askWorkflow();

      expect(checkCode.mock.calls[0][1]).not.toHaveProperty('check');
      expect(completeJson).toHaveBeenCalledTimes(4);
      expect(response.actions).toEqual([
        expect.objectContaining({
          check: { status: 'failed', note: 'KeyError' },
        }),
      ]);
    });

    it('proposes nothing when its tables do not exist, and says so', async () => {
      completeJson.mockResolvedValue(propose());
      checkCode.mockResolvedValue({ problems: ['there is no table "x"'] });

      const response = await askWorkflow();

      expect(response.actions).toEqual([]);
      expect(response.reply).toContain('there is no table "x"');
    });
  });

  describe('on the Metrics tab', () => {
    const metric = (column: string) => ({
      name: 'net_revenue',
      label: 'Net revenue',
      description: 'Paid orders.',
      table: 'orders',
      aggregation: 'sum',
      column,
    });
    const propose = (...columns: string[]) => ({
      content: {
        reply: 'This adds net revenue.',
        uiActions: columns.map((column) => ({
          type: 'set_product_metrics',
          metrics: [metric(column)],
          check: { status: 'passed', values: [] },
        })),
      },
      raw: '{}',
    });
    const askMetrics = () =>
      service.respond(
        {
          messages: [{ role: 'user', content: 'net revenue please' }],
          context: {
            ...draft,
            surface: 'data-product-metrics',
            entityId: 'dp-1',
          },
        },
        { emit: (event) => events.push(event) },
      );

    it('shows only what was worked out, with its number', async () => {
      completeJson
        .mockResolvedValueOnce(propose('nett'))
        .mockResolvedValueOnce(propose('net_amount'));
      tryProposal
        .mockResolvedValueOnce({ wrong: ['no nett'], open: [], values: [] })
        .mockResolvedValueOnce({
          wrong: [],
          open: [],
          values: [{ name: 'net_revenue', value: '12.50' }],
        });

      const response = await askMetrics();

      expect(tryProposal).toHaveBeenNthCalledWith(1, 'dp-1', {
        metrics: [metric('nett')],
      });
      expect(said()).toContain('no nett');
      expect(response.actions).toEqual([
        {
          type: 'set_product_metrics',
          metrics: [metric('net_amount')],
          check: {
            status: 'passed',
            values: [{ name: 'net_revenue', value: '12.50' }],
          },
        },
      ]);
      expect(events.map((event) => event.type)).toEqual([
        'step',
        'step_done',
        'step',
        'step_done',
      ]);
    });

    it('offers nothing that does not work, and says why', async () => {
      completeJson.mockResolvedValue(propose('nett'));
      tryProposal.mockResolvedValue({
        wrong: ['no nett'],
        open: [],
        values: [],
      });

      const response = await askMetrics();

      expect(response.actions).toEqual([]);
      expect(response.reply).toContain('I could not make this work: no nett');
      expect(tryProposal).toHaveBeenCalledTimes(1);
    });

    it('puts two proposals of one turn into one', async () => {
      completeJson.mockResolvedValue(propose('a', 'b'));
      tryProposal.mockResolvedValue({
        wrong: [],
        open: ['somebody has to check'],
        values: [],
      });

      const { actions } = await askMetrics();

      expect(actions).toHaveLength(1);
      expect(actions[0]).toMatchObject({
        metrics: [metric('a'), metric('b')],
        check: { status: 'open', note: 'somebody has to check' },
      });
    });
  });

  it('refuses tools the surface does not list, and writing tools', async () => {
    completeJson
      .mockResolvedValueOnce({
        content: {
          toolCalls: [
            { tool: 'search_sources', input: {} },
            { tool: 'lookup_glossary', input: {} },
          ],
        },
        raw: '{}',
      })
      .mockResolvedValueOnce({ content: { reply: 'ok' }, raw: '{}' });

    await ask('anything');

    expect(callTool).not.toHaveBeenCalled();
    const results = said();
    expect(results).toContain('"search_sources\\" is not available here');
    expect(results).toContain('lookup_glossary');
  });

  it('lists only the surface tools in the prompt', () => {
    const prompt = buildSystemPrompt(draft, assistantSurfaces['data-product'], [
      tool('suggest_data_product_inputs'),
    ]);
    expect(prompt).toContain('drafting a new Data Product');
    expect(prompt).toContain('- suggest_data_product_inputs:');
    expect(prompt).not.toContain('navigate');
    expect(prompt).not.toContain('Classifyre assistant');
  });

  it('returns changes as a proposal after the SQL check passes', async () => {
    completeJson.mockResolvedValueOnce({
      content: {
        reply: 'Apply it?',
        uiActions: [
          { type: 'set_sql', sql: 'SELECT o.id FROM s.p.orders o' },
          {
            type: 'patch_fields',
            patches: [{ path: 'name', value: 'Orders' }],
          },
          { type: 'navigate', route: '/sources' },
        ],
      },
      raw: '{}',
    });
    callTool.mockResolvedValue({ ok: true, result: { problems: [] } });

    const response = await ask('orders');

    expect(callTool).toHaveBeenCalledWith('preview_data_product_port', {
      sqlDefinition: 'SELECT o.id FROM s.p.orders o',
    });
    expect(events.map((event) => event.type)).toEqual(['step', 'step_done']);
    expect(events[0]).toMatchObject({ tool: 'check_sql' });
    expect(response.actions.map((action) => action.type)).toEqual([
      'set_sql',
      'patch_fields',
    ]);
  });

  it("tries the SQL of a workflow's canvas as a query", async () => {
    completeJson.mockResolvedValueOnce({
      content: {
        reply: 'Apply it?',
        uiActions: [
          { type: 'set_sql', sql: 'SELECT o.id FROM s.p.orders o' },
          { type: 'set_cell', cellId: 'main', source: 'x = 1' },
        ],
      },
      raw: '{}',
    });
    callTool.mockResolvedValue({ ok: true, result: { rows: [] } });

    const response = await service.respond(
      {
        messages: [{ role: 'user', content: 'orders' }],
        context: { ...draft, surface: 'workflow-table', title: 'result' },
      },
      { emit: (event) => events.push(event) },
    );

    expect(callTool).toHaveBeenCalledWith('query_data', {
      sql: 'SELECT o.id FROM s.p.orders o',
      maxRows: 1,
    });
    // The canvas writes the code, the chat beside it does not.
    expect(response.actions.map((action) => action.type)).toEqual(['set_sql']);
  });

  it('sends broken SQL back to the model to fix', async () => {
    completeJson
      .mockResolvedValueOnce({
        content: {
          reply: 'Here.',
          uiActions: [{ type: 'set_sql', sql: 'SELECT nope FROM t' }],
        },
        raw: '{}',
      })
      .mockResolvedValueOnce({
        content: {
          reply: 'Fixed.',
          uiActions: [{ type: 'set_sql', sql: 'SELECT t.id FROM t' }],
        },
        raw: '{}',
      });
    callTool
      .mockResolvedValueOnce({
        ok: true,
        result: { problems: ['column nope does not exist'] },
      })
      .mockResolvedValueOnce({ ok: true, result: { problems: [] } });

    const response = await ask('ids');

    expect(said()).toContain('column nope does not exist');
    expect(response.reply).toBe('Fixed.');
  });

  it('keeps a save on its own', async () => {
    completeJson.mockResolvedValueOnce({
      content: {
        reply: 'Saving.',
        uiActions: [
          { type: 'save_data_product', intent: 'draft' },
          { type: 'patch_fields', patches: [{ path: 'name', value: 'X' }] },
        ],
      },
      raw: '{}',
    });

    const response = await ask('save it');

    expect(response.actions.map((action) => action.type)).toEqual([
      'patch_fields',
    ]);
  });

  it('sends the next steps along with the answer', async () => {
    completeJson.mockResolvedValueOnce({
      content: {
        reply: 'Orders are in sales.orders.',
        suggestions: [
          { label: 'Which columns does it have?', kind: 'question' },
          { label: 'Put it on the canvas', kind: 'change' },
        ],
      },
      raw: '{}',
    });

    const response = await ask('where are orders?');

    expect(response.suggestions).toEqual([
      { label: 'Which columns does it have?', kind: 'question' },
      { label: 'Put it on the canvas', kind: 'change' },
    ]);
  });

  it('asks again when a turn comes back empty', async () => {
    completeJson
      .mockResolvedValueOnce({ content: {}, raw: '{}' })
      .mockResolvedValueOnce({ content: { reply: 'Here.' }, raw: '{}' });

    const response = await ask('hi');

    expect(completeJson).toHaveBeenCalledTimes(2);
    expect(response.reply).toBe('Here.');
  });

  it('stops when the person stops it', async () => {
    const stop = new AbortController();
    completeJson.mockImplementation(
      () =>
        new Promise(() => {
          stop.abort();
        }),
    );

    await expect(ask('long question', stop.signal)).rejects.toBeInstanceOf(
      AssistantStoppedError,
    );
  });

  it('says so when the step budget runs out', async () => {
    completeJson.mockResolvedValue({
      content: {
        toolCalls: [{ tool: 'suggest_data_product_inputs', input: {} }],
      },
      raw: '{}',
    });
    callTool.mockResolvedValue({ ok: true, result: {} });

    const response = await ask('loop');

    expect(response.reply).toContain('ran out of steps');
    expect(response.actions).toEqual([]);
  });
});
