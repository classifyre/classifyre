import { Test, TestingModule } from '@nestjs/testing';
import type { AssistantStreamEvent } from '@workspace/schemas/assistant';
import { AiClientService } from '../ai';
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
    events = [];
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssistantService,
        { provide: AiClientService, useValue: { completeJson } },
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
