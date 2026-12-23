import Anthropic from '@anthropic-ai/sdk';
import type { AiProviderRuntimeConfig } from '../types';
import { ClaudeProvider } from './claude.provider';

jest.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    readonly status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }
  class AuthenticationError extends APIError {}
  class RateLimitError extends APIError {}
  class NotFoundError extends APIError {}
  class APIConnectionError extends Error {}
  const MockClient = jest.fn();
  (MockClient as unknown as Record<string, unknown>).APIError = APIError;
  return {
    __esModule: true,
    default: MockClient,
    APIError,
    AuthenticationError,
    RateLimitError,
    NotFoundError,
    APIConnectionError,
  };
});

const MockAnthropic = Anthropic as unknown as jest.Mock;
const create = jest.fn();

const config: AiProviderRuntimeConfig = {
  provider: 'CLAUDE',
  model: 'claude-sonnet-4-5',
  apiKey: '[REDACTED]',
  baseUrl: null,
  supportsVision: false,
};

describe('ClaudeProvider.completeWithTools', () => {
  beforeEach(() => {
    create.mockReset();
    MockAnthropic.mockImplementation(() => ({
      messages: { create },
    }));
  });

  it('separates system prompt, passes Anthropic tools, and extracts tool_use blocks', async () => {
    create.mockResolvedValueOnce({
      content: [
        { type: 'text', text: 'Approving request.' },
        {
          type: 'tool_use',
          id: 'tu-1',
          name: 'approve_access_request',
          input: { id: 'req-1', durationDays: 14 },
        },
      ],
      usage: { input_tokens: 310, output_tokens: 64 },
    });

    const result = await new ClaudeProvider().completeWithTools(
      [
        { role: 'system', content: 'Review policy.' },
        { role: 'user', content: 'Handle req-1' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            {
              id: 'tu-0',
              name: 'get_access_request',
              arguments: { id: 'req-1' },
            },
          ],
        },
        {
          role: 'tool',
          toolCallId: 'tu-0',
          name: 'get_access_request',
          content: '{"status":"PENDING"}',
        },
      ],
      [
        {
          name: 'approve_access_request',
          description: 'Approve a request',
          parameters: {
            type: 'object',
            properties: { id: { type: 'string' } },
          },
        },
      ],
      config,
      {},
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-sonnet-4-5',
        system: 'Review policy.',
        tools: [
          expect.objectContaining({
            name: 'approve_access_request',
            input_schema: expect.objectContaining({ type: 'object' }),
          }),
        ],
      }),
    );
    expect(result.text).toBe('Approving request.');
    expect(result.toolCalls).toEqual([
      {
        id: 'tu-1',
        name: 'approve_access_request',
        arguments: { id: 'req-1', durationDays: 14 },
      },
    ]);
    expect(result.usage).toEqual({ inputTokens: 310, outputTokens: 64 });
  });

  it.each(['complete', 'completeWithTools'] as const)(
    '%s sends no temperature, which the Claude API rejects',
    async (method) => {
      create.mockResolvedValueOnce({
        content: [{ type: 'text', text: 'ok' }],
        usage: { input_tokens: 1, output_tokens: 1 },
      });
      const provider = new ClaudeProvider();
      const options = { temperature: 0.2, maxTokens: 512 };
      const messages = [{ role: 'user' as const, content: 'Hello' }];

      await (method === 'complete'
        ? provider.complete(messages, config, options)
        : provider.completeWithTools(messages, [], config, options));

      const [request] = create.mock.calls[0] as [Record<string, unknown>];
      expect(request.max_tokens).toBe(512);
      expect(request).not.toHaveProperty('temperature');
    },
  );
});
